import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { jsonError } from '@/lib/app-auth'
import { AccessCoreError, AccessCoreNoConfigurado } from '@/lib/access-core/errores'
import { crearQr, listarQr, obtenerQr, revocarQr } from '@/lib/access-core/qr'
import type { Database } from '@/lib/supabase/types'
import { borrarEnlace, obtenerOCrearEnlace, urlEnlace } from './enlaces'

type Cliente = SupabaseClient<Database>

export type MotivoQr = 'medio' | 'inactivo' | 'sin_instalacion' | 'sin_titular'

export type EstadoQr =
  | { pertenece: false }
  | {
      pertenece: true
      habilitado: boolean
      motivo?: MotivoQr
      instalacionId: string | null
      titularId: string | null
    }

export const MSG_NO_AUTORIZADO = 'No tienes acceso a este domicilio'
export const MSG_SIN_MEDIO = 'La generación de pases no está disponible para tu domicilio'
export const MSG_INACTIVO = 'La generación de pases no está disponible para tu domicilio'
export const MSG_NO_LISTO = 'El acceso de tu domicilio aún no está listo'
export const MSG_SIN_CONEXION = 'No se pudo conectar con el sistema de acceso, intenta de nuevo'
export const MSG_LIMITE = 'Demasiados intentos, espera un momento'
export const MSG_INVALIDO = 'Solicitud inválida'
export const MSG_ERROR = 'Ocurrió un error, intenta de nuevo'
export const MSG_VENCIDO = 'El pase ya venció'
export const MSG_PASE_NO_ENCONTRADO = 'Pase no encontrado'

/**
 * Estado del QR del domicilio. Pertenencia e inactividad (`private.moroso_efectivo`) salen de
 * `estado_app_domicilio` con el cliente del residente; medios, instalación y titular, con service-role.
 * Misma regla del PIN: el medio se decide solo por `concepto_pago_acceso.medios` del tipo de cuota.
 */
export async function estadoQr(residente: Cliente, admin: Cliente, domicilioId: number): Promise<EstadoQr> {
  const { data: estado, error: errEstado } = await residente.rpc('estado_app_domicilio', {
    p_domicilio_id: domicilioId,
  })
  if (errEstado) {
    if (errEstado.code === '42501') return { pertenece: false }
    throw new Error(errEstado.message)
  }
  const moroso = Boolean((estado as { moroso?: boolean } | null)?.moroso)

  const { data: dom, error: errDom } = await admin
    .from('domicilios')
    .select('titular_id, fraccionamientos(instalacion_id)')
    .eq('id', domicilioId)
    .single()
  if (errDom || !dom) throw new Error(errDom?.message ?? 'domicilio sin fila')
  const instalacionId =
    (dom.fraccionamientos as { instalacion_id: string | null } | null)?.instalacion_id ?? null
  const titularId = (dom.titular_id as string | null) ?? null

  // `domicilio_concepto` y `concepto_pago_acceso` no tienen FK directa (ambas apuntan a
  // `conceptos_pago`), así que PostgREST no puede embeberlas: dos consultas.
  const { data: conc, error: errConc } = await admin
    .from('domicilio_concepto')
    .select('concepto_id')
    .eq('domicilio_id', domicilioId)
    .limit(1)
    .maybeSingle()
  if (errConc) throw new Error(errConc.message)
  let medios: string[] = []
  if (conc) {
    const { data: acceso, error: errAcceso } = await admin
      .from('concepto_pago_acceso')
      .select('medios')
      .eq('concepto_pago_id', conc.concepto_id)
      .maybeSingle()
    if (errAcceso) throw new Error(errAcceso.message)
    medios = (acceso?.medios as string[] | null) ?? []
  }
  const tieneMedio = medios.includes('qr')

  const motivo: MotivoQr | undefined = !instalacionId
    ? 'sin_instalacion'
    : !titularId
      ? 'sin_titular'
      : !tieneMedio
        ? 'medio'
        : moroso
          ? 'inactivo'
          : undefined
  return { pertenece: true, habilitado: !motivo, ...(motivo ? { motivo } : {}), instalacionId, titularId }
}

const conZona = z.string().refine((v) => /(Z|[+-]\d{2}:?\d{2})$/i.test(v) && !Number.isNaN(Date.parse(v)), {
  message: 'Fecha con zona requerida',
})

export const paseQrSchema = z
  .object({
    label: z.string().trim().min(1).max(60),
    valid_from: conZona,
    valid_until: conZona,
    max_uses: z.number().int().min(1).max(5),
  })
  .refine((v) => Date.parse(v.valid_until) > Date.parse(v.valid_from), { path: ['valid_until'] })
  .refine((v) => Date.parse(v.valid_until) > Date.now(), { path: ['valid_until'] })

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Traduce un error de access-core a la respuesta de la app; relanza lo demás. */
function respuestaAccessCore(e: unknown, origen: string): Response {
  if (e instanceof AccessCoreError) {
    console.error(`${origen}: access-core`, e.status, e.code, e.message)
    if (e.status === 429) return jsonError(429, MSG_LIMITE)
    if (e.status === 0 || e.status >= 500) return jsonError(503, MSG_SIN_CONEXION)
    if (e.status === 400 || e.status === 422) return jsonError(400, MSG_INVALIDO)
    return jsonError(502, MSG_ERROR)
  }
  if (e instanceof AccessCoreNoConfigurado) {
    console.error(`${origen}: access-core`, e.message)
    return jsonError(503, MSG_SIN_CONEXION)
  }
  console.error(origen, e instanceof Error ? e.message : e)
  return jsonError(500, MSG_ERROR)
}

export async function listarPases(residente: Cliente, admin: Cliente, domicilioId: number): Promise<Response> {
  try {
    const estado = await estadoQr(residente, admin, domicilioId)
    if (!estado.pertenece) return jsonError(403, MSG_NO_AUTORIZADO)
    const pases =
      estado.instalacionId && estado.titularId ? await listarQr(estado.instalacionId, estado.titularId) : []
    return Response.json({
      habilitado: estado.habilitado,
      ...(estado.motivo ? { motivo: estado.motivo } : {}),
      pases,
    })
  } catch (e) {
    return respuestaAccessCore(e, 'GET qr app')
  }
}

export async function crearPase(
  residente: Cliente,
  admin: Cliente,
  domicilioId: number,
  request: Request,
): Promise<Response> {
  const llave = request.headers.get('x-idempotency-key')?.trim() ?? ''
  if (!UUID.test(llave)) return jsonError(400, MSG_INVALIDO)
  let cuerpo: unknown
  try {
    cuerpo = await request.json()
  } catch {
    return jsonError(400, MSG_INVALIDO)
  }
  const datos = paseQrSchema.safeParse(cuerpo)
  if (!datos.success) return jsonError(400, MSG_INVALIDO)

  try {
    const estado = await estadoQr(residente, admin, domicilioId)
    if (!estado.pertenece) return jsonError(403, MSG_NO_AUTORIZADO)
    if (estado.motivo === 'sin_instalacion' || estado.motivo === 'sin_titular') return jsonError(409, MSG_NO_LISTO)
    if (estado.motivo === 'medio') return jsonError(403, MSG_SIN_MEDIO)
    if (estado.motivo === 'inactivo') return jsonError(403, MSG_INACTIVO)
    const qr = await crearQr(
      estado.instalacionId!,
      { holder_id: estado.titularId!, ...datos.data },
      `qr:${domicilioId}:${llave}`,
    )
    return Response.json(qr, { status: 201 })
  } catch (e) {
    return respuestaAccessCore(e, 'POST qr app')
  }
}

export async function revocarPase(
  residente: Cliente,
  admin: Cliente,
  domicilioId: number,
  qrId: string,
): Promise<Response> {
  try {
    const estado = await estadoQr(residente, admin, domicilioId)
    if (!estado.pertenece) return jsonError(403, MSG_NO_AUTORIZADO)
    if (!estado.instalacionId || !estado.titularId) return jsonError(409, MSG_NO_LISTO)
    let qr
    try {
      qr = await obtenerQr(estado.instalacionId, qrId)
    } catch (e) {
      if (e instanceof AccessCoreError && e.status === 404) {
        // Ya no existe en access-core: se limpia el enlace, acotado al domicilio del residente.
        await borrarEnlaceSinFallar(admin, qrId, domicilioId)
        return new Response(null, { status: 204 })
      }
      throw e
    }
    if (qr.holder_id !== estado.titularId) return jsonError(403, MSG_NO_AUTORIZADO)
    try {
      await revocarQr(estado.instalacionId, qrId, `qr-revocar:${domicilioId}:${qrId}`)
    } catch (e) {
      if (!(e instanceof AccessCoreError && e.status === 404)) throw e
    }
    await borrarEnlaceSinFallar(admin, qrId, domicilioId)
    return new Response(null, { status: 204 })
  } catch (e) {
    return respuestaAccessCore(e, 'DELETE qr app')
  }
}

/**
 * Enlace público corto del pase (`POST …/qr/{qrId}/enlace` → `{ url }`). Mismo patrón que revocar:
 * pertenencia, instalación y titular, `obtenerQr` con holder del titular y pase no vencido.
 */
export async function enlacePase(
  residente: Cliente,
  admin: Cliente,
  domicilioId: number,
  qrId: string,
  request: Request,
): Promise<Response> {
  try {
    const estado = await estadoQr(residente, admin, domicilioId)
    if (!estado.pertenece) return jsonError(403, MSG_NO_AUTORIZADO)
    if (!estado.instalacionId || !estado.titularId) return jsonError(409, MSG_NO_LISTO)
    let qr
    try {
      qr = await obtenerQr(estado.instalacionId, qrId)
    } catch (e) {
      if (e instanceof AccessCoreError && e.status === 404) return jsonError(404, MSG_PASE_NO_ENCONTRADO)
      throw e
    }
    if (qr.holder_id !== estado.titularId) return jsonError(403, MSG_NO_AUTORIZADO)
    if (qr.status === 'expired' || Date.parse(qr.valid_until) <= Date.now()) return jsonError(409, MSG_VENCIDO)
    const { data: dom, error } = await admin
      .from('domicilios')
      .select('fraccionamiento_id')
      .eq('id', domicilioId)
      .single()
    if (error || !dom) throw new Error(error?.message ?? 'domicilio sin fila')
    const token = await obtenerOCrearEnlace(admin, {
      domicilioId,
      fraccionamientoId: dom.fraccionamiento_id,
      qrId,
    })
    return Response.json({ url: urlEnlace(token, request) })
  } catch (e) {
    return respuestaAccessCore(e, 'POST qr enlace app')
  }
}

/** El pase ya se revocó: un error al borrar su enlace no debe reportarse como fallo al residente. */
async function borrarEnlaceSinFallar(admin: Parameters<typeof borrarEnlace>[0], qrId: string, domicilioId: number) {
  try {
    await borrarEnlace(admin, qrId, domicilioId)
  } catch (e) {
    console.error(`borrarEnlace: no se pudo borrar el enlace del pase ${qrId}`, e instanceof Error ? e.message : e)
  }
}
