import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import { AccessCoreError, AccessCoreNoConfigurado } from '@/lib/access-core/errores'
import { generarPin } from '@/lib/access-core/titulares'
import { parseRouteId } from '@/lib/route-id'
import { createAdminClient } from '@/lib/supabase/admin'
import { MSG_PIN_SIN_SINCRONIZAR } from '@/features/pin/messages'

const MSG_NO_ENCONTRADO = 'Domicilio no encontrado'
const MSG_SOLO_PRINCIPAL = 'Solo el residente principal puede generar el PIN'
const MSG_YA_TIENE = 'El domicilio ya tiene PIN'
const MSG_EN_CURSO = 'El PIN ya se está generando, intenta en un momento'
const MSG_SIN_MEDIO = 'Tu tipo de cuota no incluye PIN'
const MSG_LIMITE = 'Demasiados intentos, espera un momento'
const MSG_ERROR_API = 'No se pudo generar el PIN, intenta de nuevo'
const MSG_ERROR = 'Ocurrió un error, intenta de nuevo'

/** Un candado más viejo que esto se considera abandonado (la petición murió a medias). */
const CANDADO_VENCE_MS = 2 * 60 * 1000

type Admin = ReturnType<typeof createAdminClient>

async function tienePin(admin: Admin, domicilioId: number) {
  const { count, error } = await admin
    .from('pines_acceso')
    .select('domicilio_id', { count: 'exact', head: true })
    .eq('domicilio_id', domicilioId)
  if (error) throw new Error(error.message)
  return (count ?? 0) > 0
}

/** Toma el candado del domicilio; devuelve su `created_at` o `null` si otra petición lo tiene. */
async function tomarCandado(admin: Admin, domicilioId: number) {
  const vencido = new Date(Date.now() - CANDADO_VENCE_MS).toISOString()
  const { error: errVencido } = await admin
    .from('pin_generaciones')
    .delete()
    .eq('domicilio_id', domicilioId)
    .lt('created_at', vencido)
  if (errVencido) throw new Error(errVencido.message)
  const { data, error } = await admin
    .from('pin_generaciones')
    .insert({ domicilio_id: domicilioId })
    .select('created_at')
    .single()
  if (!error) return (data as { created_at: string }).created_at
  if (error.code === '23505') return null
  throw new Error(error.message)
}

/**
 * El residente principal genera el PIN de su domicilio (una sola vez). Pertenencia y principal se
 * validan con el cliente del residente; después, service-role. Un candado por domicilio
 * (`pin_generaciones`) evita que dos principales pidan a access-core dos PIN distintos a la vez.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const domicilioId = parseRouteId((await params).id)
  if (domicilioId === null) return jsonError(404, MSG_NO_ENCONTRADO)

  try {
    const { data: yo, error: errYo } = await auth.supabase
      .from('residentes')
      .select('es_principal')
      .eq('domicilio_id', domicilioId)
      .eq('user_id', auth.userId)
      .limit(1)
      .maybeSingle()
    if (errYo) throw new Error(errYo.message)
    if (!yo) return jsonError(404, MSG_NO_ENCONTRADO)
    if (!yo.es_principal) return jsonError(403, MSG_SOLO_PRINCIPAL)

    const { data: estado, error: errEstado } = await auth.supabase.rpc('estado_app_domicilio', {
      p_domicilio_id: domicilioId,
    })
    if (errEstado) {
      if (errEstado.code === '42501') return jsonError(404, MSG_NO_ENCONTRADO)
      throw new Error(errEstado.message)
    }

    // Validado el principal: a partir de aquí service-role.
    const admin = createAdminClient()
    if (await tienePin(admin, domicilioId)) return jsonError(409, MSG_YA_TIENE)
    if (!(estado as { mostrar_pin?: boolean } | null)?.mostrar_pin) return jsonError(422, MSG_SIN_MEDIO)

    const { data: dom, error: errDom } = await admin
      .from('domicilios')
      .select('fraccionamiento_id, titular_id, fraccionamientos(instalacion_id)')
      .eq('id', domicilioId)
      .single()
    if (errDom || !dom) throw new Error(errDom?.message ?? 'domicilio sin fila')
    const instalacionId = (dom.fraccionamientos as { instalacion_id: string | null } | null)?.instalacion_id ?? null
    if (!instalacionId || !dom.titular_id) return jsonError(422, MSG_PIN_SIN_SINCRONIZAR)

    const candado = await tomarCandado(admin, domicilioId)
    if (candado === null) return jsonError(409, MSG_EN_CURSO)
    try {
      // Re-chequeo bajo el candado: otro principal pudo terminar entre la primera lectura y el candado.
      if (await tienePin(admin, domicilioId)) return jsonError(409, MSG_YA_TIENE)

      let pin: string
      try {
        pin = await generarPin(instalacionId, dom.titular_id)
      } catch (e) {
        if (e instanceof AccessCoreError && e.status === 429) return jsonError(429, MSG_LIMITE)
        if (e instanceof AccessCoreError || e instanceof AccessCoreNoConfigurado) {
          console.error('POST pin app: access-core', e.message)
          return jsonError(502, MSG_ERROR_API)
        }
        throw e
      }

      const fila = { domicilio_id: domicilioId, fraccionamiento_id: dom.fraccionamiento_id, pin }
      let { error: errPin } = await admin.from('pines_acceso').insert(fila)
      if (errPin) ({ error: errPin } = await admin.from('pines_acceso').insert(fila))
      // Solo el id y el mensaje de Postgres (nunca la fila, que lleva el PIN).
      if (errPin) {
        throw new Error(
          `PIN generado en access-core sin guardar (domicilio ${domicilioId}): ${errPin.message}`,
        )
      }
      return Response.json({ pin }, { status: 201 })
    } finally {
      // Solo el candado propio: si esta petición tardó y otra lo tomó por vencido, no se lo quita.
      const { error } = await admin
        .from('pin_generaciones')
        .delete()
        .eq('domicilio_id', domicilioId)
        .eq('created_at', candado)
      if (error) console.error('POST pin app: no se pudo liberar el candado', error.message)
    }
  } catch (e) {
    console.error('POST pin app', e instanceof Error ? e.message : e)
    return jsonError(500, MSG_ERROR)
  }
}
