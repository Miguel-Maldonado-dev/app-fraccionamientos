import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { jsonError } from '@/lib/app-auth'
import type { Database } from '@/lib/supabase/types'
import { ajustarComision, comisionStripe, idPaymentIntent, registrarIntentoPagado, type PaymentIntentsStripe } from './registro'
import { retornoValido } from './retorno'
import { calcularCobro, centavosAPesos, TARIFA_OMISION, type ComisionACargo, type Tarifa } from './calculo'

type Cliente = SupabaseClient<Database>

/** Lo mínimo de `stripe.checkout.sessions` que se usa (facilita simularlo en pruebas). */
export type SesionStripe = {
  id: string
  url: string | null
  status: string | null
  expires_at: number
  payment_status?: string | null
  payment_intent?: unknown
}
export type SesionesStripe = {
  create(params: Record<string, unknown>, opts: { stripeAccount: string; idempotencyKey: string }): Promise<SesionStripe>
  retrieve(id: string, params: Record<string, unknown>, opts: { stripeAccount: string }): Promise<SesionStripe>
  expire(id: string, params: Record<string, unknown>, opts: { stripeAccount: string }): Promise<SesionStripe>
}

export const MIN_CUOTAS = 1
export const MAX_CUOTAS = 24
export const MINUTOS_SESION = 35

export const MSG_NO_ENCONTRADO = 'Domicilio no encontrado'
export const MSG_NO_DISPONIBLE = 'El pago en línea no está disponible para tu fraccionamiento'
export const MSG_INVALIDO = 'Elige entre 1 y 24 cuotas'
export const MSG_CUOTAS = 'Alguna de las cuotas ya no se puede pagar'
export const MSG_EN_PROCESO = 'Ya hay un pago en proceso para alguna de estas cuotas'
export const MSG_STRIPE = 'No se pudo iniciar el pago, intenta de nuevo'
export const MSG_MINIMO = 'El monto mínimo para pagar en línea es $10.00'
/** Mínimo de Stripe para cobrar en MXN, en centavos. */
export const MINIMO_CENTAVOS = 1000
export const MSG_ERROR = 'Ocurrió un error, intenta de nuevo'
export const LINEA_COMISION = 'Comisión por pago en línea'

const ESTATUS_PAGABLES = ['Pendiente', 'Vencido']

type Cuenta = { cuenta_id: string; cobros_habilitados: boolean; comision_a_cargo: ComisionACargo }
type CuotaPagable = { id: number; concepto: string; periodo: string; importe: number; vencida: boolean }
type CuotaInterna = CuotaPagable & { recargo: number; descuento: number }
type ItemIntento = { cuota_id: number; importe: number }

class ErrorRespuesta extends Error {
  constructor(readonly status: number, mensaje: string) {
    super(mensaje)
  }
}

async function contexto(residente: Cliente, admin: Cliente, domicilioId: number) {
  const { error } = await residente.rpc('estado_app_domicilio', { p_domicilio_id: domicilioId })
  if (error) {
    if (error.code === '42501') throw new ErrorRespuesta(404, MSG_NO_ENCONTRADO)
    throw new Error(error.message)
  }
  const { data: dom, error: errDom } = await admin
    .from('domicilios')
    .select('fraccionamiento_id')
    .eq('id', domicilioId)
    .single()
  if (errDom || !dom) throw new Error(errDom?.message ?? 'domicilio sin fila')
  const fraccionamientoId = dom.fraccionamiento_id as number
  const [{ data: cuenta, error: errCuenta }, { data: ajustes, error: errAjustes }] = await Promise.all([
    admin
      .from('stripe_cuentas')
      .select('cuenta_id, cobros_habilitados, comision_a_cargo')
      .eq('fraccionamiento_id', fraccionamientoId)
      .maybeSingle(),
    admin.from('ajustes_plataforma').select('stripe_pct, stripe_fijo').maybeSingle(),
  ])
  if (errCuenta) throw new Error(errCuenta.message)
  if (errAjustes) throw new Error(errAjustes.message)
  const tarifa: Tarifa = ajustes
    ? { pct: Number(ajustes.stripe_pct), fijo: Number(ajustes.stripe_fijo) }
    : TARIFA_OMISION
  return { fraccionamientoId, cuenta: (cuenta as Cuenta | null) ?? null, tarifa }
}

/** Centavos de un monto en pesos (el mismo redondeo para el jsonb congelado y las líneas de Checkout). */
const centavos = (pesos: number) => Math.round(pesos * 100)
const aCentavo = (pesos: number) => centavos(pesos) / 100

async function cuotasPagables(admin: Cliente, domicilioId: number, ids?: number[]): Promise<CuotaInterna[]> {
  let q = admin
    .from('cuotas_info')
    .select('id, concepto, periodo, importe_cuota, monto_recargo, monto_descuento, estatus, estatus_calculado')
    .eq('domicilio_id', domicilioId)
    .in('estatus', ESTATUS_PAGABLES)
  if (ids) q = q.in('id', ids)
  const { data, error } = await q.order('fecha_vencimiento', { ascending: true })
  if (error) throw new Error(error.message)
  return (data ?? []).map((c) => ({
    id: c.id as number,
    concepto: c.concepto ?? '',
    periodo: c.periodo ?? '',
    importe: aCentavo(Number(c.importe_cuota ?? 0)),
    recargo: aCentavo(Math.max(0, Number(c.monto_recargo ?? 0))),
    descuento: aCentavo(Math.max(0, Number(c.monto_descuento ?? 0))),
    vencida: c.estatus === 'Vencido' || c.estatus_calculado === 'Vencido' || c.estatus_calculado === 'En gracia',
  }))
}

type IntentoAbierto = Montos & {
  id: number
  cuotas: ItemIntento[]
  sesion_id: string | null
  cuenta_id: string
  fraccionamiento_id: number
  domicilio_id: number
}

async function intentosAbiertos(admin: Cliente, domicilioId: number): Promise<IntentoAbierto[]> {
  const { data, error } = await admin
    .from('pagos_en_linea')
    .select('id, cuotas, sesion_id, cuenta_id, importe, comision, total, fraccionamiento_id, domicilio_id')
    .eq('domicilio_id', domicilioId)
    .eq('estado', 'abierto')
  if (error) throw new Error(error.message)
  return (data ?? []) as unknown as IntentoAbierto[]
}

async function marcarExpirado(admin: Cliente, id: number, detalle?: string) {
  const { error } = await admin
    .from('pagos_en_linea')
    .update({ estado: 'expirado', ...(detalle ? { detalle } : {}) })
    .eq('id', id)
    .eq('estado', 'abierto')
  if (error) throw new Error(error.message)
}

const manejar = async (fn: () => Promise<Response>) => {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof ErrorRespuesta) return jsonError(e.status, e.message)
    console.error('[pagos-en-linea]', e)
    return jsonError(500, MSG_ERROR)
  }
}

/**
 * `GET /api/app/domicilios/{id}/pagos/opciones`: si el pago en línea está disponible, quién paga la
 * comisión, la tarifa y las cuotas pendientes o vencidas (`en_proceso` si ya tienen un intento abierto).
 */
export function opcionesPago(
  residente: Cliente,
  admin: Cliente,
  domicilioId: number,
  conciliar?: { stripe: () => SesionesStripe; pagos: () => PaymentIntentsStripe; despues: (tarea: () => Promise<void>) => void },
): Promise<Response> {
  return manejar(async () => {
    const { cuenta, tarifa } = await contexto(residente, admin, domicilioId)
    const disponible = Boolean(cuenta?.cobros_habilitados)
    // Respaldo del webhook: antes de listar, los intentos abiertos ya cobrados en Stripe se registran.
    if (conciliar) {
      await conciliarIntentos(admin, await intentosAbiertos(admin, domicilioId), conciliar)
      try {
        await ajustarComisionesPendientes(admin, await pagadosSinComision(admin, domicilioId), conciliar)
      } catch (e) {
        console.error('[pagos-en-linea] no se pudieron revisar las comisiones pendientes', e)
      }
    }
    const [cuotas, abiertos] = await Promise.all([
      cuotasPagables(admin, domicilioId),
      intentosAbiertos(admin, domicilioId),
    ])
    const enProceso = new Set(abiertos.flatMap((i) => i.cuotas.map((c) => c.cuota_id)))
    return Response.json({
      disponible,
      comision_a_cargo: cuenta?.comision_a_cargo ?? 'fraccionamiento',
      tarifa,
      cuotas: cuotas.map((c) => ({
        id: c.id,
        concepto: c.concepto,
        periodo: c.periodo,
        importe: c.importe,
        vencida: c.vencida,
        en_proceso: enProceso.has(c.id),
      })),
    })
  })
}

const esquemaSesion = z.object({
  cuota_ids: z.array(z.number().int().positive()).min(MIN_CUOTAS).max(MAX_CUOTAS),
  // Dirección de la app a la que vuelve la página de éxito; si no es válida se ignora.
  retorno: z.string().optional(),
})

const mismoConjunto = (a: number[], b: number[]) =>
  a.length === b.length && [...a].sort((x, y) => x - y).every((v, i) => v === [...b].sort((x, y) => x - y)[i])

type Montos = { importe: number; comision: number; total: number }

/** `{ url, expira, importe, comision, total }` (montos en pesos, los que cobra la sesión). */
const respuestaSesion = (s: SesionStripe, m: Montos) =>
  Response.json({
    url: s.url,
    expira: new Date(s.expires_at * 1000).toISOString(),
    importe: Number(m.importe),
    comision: Number(m.comision),
    total: Number(m.total),
  })

/**
 * `POST /api/app/domicilios/{id}/pagos/sesion` con `{ cuota_ids }` → `{ url, expira, importe, comision, total }` (§4.3).
 * Reutiliza la sesión abierta si las cuotas son las mismas; rechaza si se traslapan con otro intento.
 */
export function crearSesionPago(
  residente: Cliente,
  admin: Cliente,
  sesiones: () => SesionesStripe,
  userId: string,
  domicilioId: number,
  request: Request,
): Promise<Response> {
  return manejar(async () => {
    const cuerpo = esquemaSesion.safeParse(await request.json().catch(() => null))
    if (!cuerpo.success) return jsonError(400, MSG_INVALIDO)
    const ids = [...new Set(cuerpo.data.cuota_ids)]

    const { fraccionamientoId, cuenta, tarifa } = await contexto(residente, admin, domicilioId)
    if (!cuenta?.cobros_habilitados) return jsonError(409, MSG_NO_DISPONIBLE)

    const cuotas = await cuotasPagables(admin, domicilioId, ids)
    if (cuotas.length !== ids.length) return jsonError(422, MSG_CUOTAS)

    const stripe = sesiones()
    const pedidas = new Set(ids)
    for (const intento of await intentosAbiertos(admin, domicilioId)) {
      const suyas = intento.cuotas.map((c) => c.cuota_id)
      if (!suyas.some((id) => pedidas.has(id))) continue
      if (!intento.sesion_id) {
        await marcarExpirado(admin, intento.id, 'Sin sesión de Stripe')
        continue
      }
      const sesion = await stripe.retrieve(intento.sesion_id, {}, { stripeAccount: intento.cuenta_id })
      if (sesion.status === 'expired') {
        await marcarExpirado(admin, intento.id)
        continue
      }
      const abierta = sesion.status === 'open' && Boolean(sesion.url)
      const vigente = abierta && sesion.expires_at * 1000 > Date.now() + 60_000
      if (!mismoConjunto(suyas, ids)) return jsonError(409, MSG_EN_PROCESO)
      if (vigente) return respuestaSesion(sesion, intento)
      if (abierta) {
        // Vence en menos de un minuto: se expira en Stripe y se crea una nueva.
        await stripe.expire(intento.sesion_id, {}, { stripeAccount: intento.cuenta_id })
        await marcarExpirado(admin, intento.id, 'Sesión reemplazada antes de vencer')
        continue
      }
      return jsonError(409, MSG_EN_PROCESO)
    }

    if (cuotas.some((c) => c.importe <= 0)) return jsonError(422, MSG_MINIMO)
    const importe = cuotas.reduce((s, c) => s + centavos(c.importe), 0) / 100
    const cobro = calcularCobro(importe, tarifa, cuenta.comision_a_cargo)
    if (cobro.total < MINIMO_CENTAVOS) return jsonError(422, MSG_MINIMO)
    const { data: intento, error: errIntento } = await admin
      .from('pagos_en_linea')
      .insert({
        fraccionamiento_id: fraccionamientoId,
        domicilio_id: domicilioId,
        user_id: userId,
        cuotas: cuotas.map((c) => ({ cuota_id: c.id, importe: c.importe, recargo: c.recargo, descuento: c.descuento })),
        tarifa_pct: tarifa.pct,
        tarifa_fijo: tarifa.fijo,
        importe: centavosAPesos(cobro.importe),
        comision: centavosAPesos(cobro.comision),
        total: centavosAPesos(cobro.total),
        cuenta_id: cuenta.cuenta_id,
      })
      .select('id')
      .single()
    if (errIntento?.code === 'P0010') return jsonError(409, MSG_EN_PROCESO)
    if (errIntento || !intento) throw new Error(errIntento?.message ?? 'intento sin fila')
    const intentoId = String(intento.id)

    const base = urlBase(request)
    const linea = (nombre: string, centavos: number) => ({
      quantity: 1,
      price_data: { currency: 'mxn', unit_amount: centavos, product_data: { name: nombre } },
    })
    const line_items = cuotas.map((c) => linea(`${c.concepto} ${c.periodo}`.trim() || 'Cuota', centavos(c.importe)))
    if (cobro.comision > 0) line_items.push(linea(LINEA_COMISION, cobro.comision))

    const retorno = retornoValido(cuerpo.data.retorno)
    const consultaRetorno = retorno ? `?app=${encodeURIComponent(retorno)}` : ''
    let sesion: SesionStripe
    try {
      sesion = await stripe.create(
        {
          mode: 'payment',
          allowed_payment_method_types: ['card'],
          currency: 'mxn',
          line_items,
          expires_at: Math.floor(Date.now() / 1000) + MINUTOS_SESION * 60,
          success_url: `${base}/pago/exito${consultaRetorno}`,
          cancel_url: `${base}/pago/cancelado${consultaRetorno}`,
          client_reference_id: intentoId,
          metadata: { intento_id: intentoId },
          payment_intent_data: { metadata: { intento_id: intentoId } },
        },
        { stripeAccount: cuenta.cuenta_id, idempotencyKey: `pago-en-linea-${intentoId}` },
      )
    } catch (e) {
      console.error('[pagos-en-linea] stripe', e)
      await marcarExpirado(admin, intento.id, 'No se pudo crear la sesión de Stripe')
      return jsonError(502, MSG_STRIPE)
    }
    const { error: errUpd } = await admin.from('pagos_en_linea').update({ sesion_id: sesion.id }).eq('id', intento.id)
    if (errUpd) throw new Error(errUpd.message)
    return respuestaSesion(sesion, {
      importe: centavosAPesos(cobro.importe),
      comision: centavosAPesos(cobro.comision),
      total: centavosAPesos(cobro.total),
    })
  })
}

/** `PUBLIC_SITE_URL` sin `/` final; fuera de producción, el origen de la petición. */
function urlBase(request: Request): string {
  const configurada = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, '')
  if (!configurada && process.env.NODE_ENV === 'production') throw new Error('Falta PUBLIC_SITE_URL')
  return configurada || new URL(request.url).origin
}

/**
 * Respaldo por si se pierde el webhook: consulta en Stripe cada intento abierto del domicilio. Si la
 * sesión ya se cobró, lo registra con la misma RPC (idempotente) que usa el webhook; si venció, lo
 * marca expirado. Un error con un intento solo se registra en el log: no impide mostrar las opciones.
 */
export async function conciliarIntentos(
  admin: Cliente,
  abiertos: IntentoAbierto[],
  deps: { stripe: () => SesionesStripe; pagos: () => PaymentIntentsStripe; despues: (tarea: () => Promise<void>) => void },
): Promise<void> {
  for (const intento of abiertos) {
    if (!intento.sesion_id) continue
    try {
      const sesion = await deps.stripe().retrieve(intento.sesion_id, {}, { stripeAccount: intento.cuenta_id })
      if (sesion.status === 'complete' && sesion.payment_status === 'paid') {
        await registrarIntentoPagado(admin, intento, idPaymentIntent(sesion.payment_intent), deps)
      } else if (sesion.status === 'expired') {
        await marcarExpirado(admin, intento.id)
      }
    } catch (e) {
      console.error(`[pagos-en-linea] no se pudo conciliar el intento ${intento.id}`, e)
    }
  }
}

/** Intentos pagados en los últimos 7 días sin comisión real de Stripe (para ajustarla después). */
async function pagadosSinComision(admin: Cliente, domicilioId: number): Promise<IntentoSinComision[]> {
  const desde = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()
  const { data, error } = await admin
    .from('pagos_en_linea')
    .select('id, cuenta_id, payment_intent_id')
    .eq('domicilio_id', domicilioId)
    .eq('estado', 'pagado')
    .is('comision_stripe', null)
    .gte('pagado_at', desde)
  if (error) throw new Error(error.message)
  return (data ?? []) as IntentoSinComision[]
}

type IntentoSinComision = { id: number; cuenta_id: string; payment_intent_id: string | null }

/** Obtiene la comisión real de los intentos pagados sin ella y la ajusta. Errores solo al log. */
export async function ajustarComisionesPendientes(
  admin: Cliente,
  intentos: IntentoSinComision[],
  deps: { pagos: () => PaymentIntentsStripe },
): Promise<void> {
  for (const intento of intentos) {
    if (!intento.payment_intent_id) continue
    try {
      const real = await comisionStripe(deps.pagos, intento.payment_intent_id, intento.cuenta_id)
      if (real !== null) await ajustarComision(admin, intento.id, real)
    } catch (e) {
      console.error(`[pagos-en-linea] no se pudo ajustar la comisión del intento ${intento.id}`, e)
    }
  }
}
