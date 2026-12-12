import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { idPaymentIntent, registrarIntentoPagado, type PaymentIntentsStripe } from './registro'

/** Lo mínimo de un evento de Stripe que usa el webhook (así las pruebas no dependen del SDK). */
export type EventoStripe = {
  id: string
  type: string
  account?: string | null
  data: { object: Record<string, unknown> }
}

export type DependenciasWebhook = {
  /** `stripe.webhooks.constructEvent`: lanza si la firma no es válida. */
  verificar: (cuerpo: string, firma: string, secreto: string) => EventoStripe
  admin: () => SupabaseClient<Database>
  /** Corre una tarea sin bloquear la respuesta (`after` de next/server). */
  despues: (tarea: () => Promise<void>) => void
  /** `stripe.paymentIntents`: para leer la comisión real del cobro. */
  pagos: () => PaymentIntentsStripe
  /** Espera entre reintentos de la comisión real (pruebas). */
  esperar?: (ms: number) => Promise<void>
  secreto: string | undefined
}

const json = (status: number, body: unknown) => Response.json(body, { status })

/** Punto de entrada: firma sobre el cuerpo crudo → 400; evento procesado o ignorado → 200; fallo de BD → 500 (Stripe reintenta). */
export async function manejarWebhook(request: Request, deps: DependenciasWebhook): Promise<Response> {
  const secreto = deps.secreto?.trim()
  if (!secreto) {
    console.error('Falta la variable de entorno STRIPE_WEBHOOK_SECRET.')
    return json(500, { error: 'Webhook no configurado' })
  }
  const firma = request.headers.get('stripe-signature')
  if (!firma) return json(400, { error: 'Firma inválida' })
  const cuerpo = await request.text()
  let evento: EventoStripe
  try {
    evento = deps.verificar(cuerpo, firma, secreto)
  } catch {
    return json(400, { error: 'Firma inválida' })
  }
  try {
    await procesarEvento(evento, deps)
  } catch (e) {
    console.error(`Webhook de Stripe ${evento.type} (${evento.id}): ${e instanceof Error ? e.message : e}`)
    return json(500, { error: 'No se pudo procesar el evento' })
  }
  return json(200, { recibido: true })
}

async function procesarEvento(evento: EventoStripe, deps: DependenciasWebhook): Promise<void> {
  switch (evento.type) {
    case 'checkout.session.completed':
      return sesionCompletada(evento, deps)
    case 'checkout.session.expired':
      return sesionExpirada(evento, deps)
    case 'account.updated':
      return cuentaActualizada(evento, deps)
    case 'account.application.deauthorized':
      return cuentaDesautorizada(evento, deps)
    default:
      return
  }
}

/** Busca el intento de `metadata.intento_id` solo si pertenece a la cuenta conectada que emitió el evento. */
async function intentoDelEvento(evento: EventoStripe, admin: SupabaseClient<Database>) {
  const sesion = evento.data.object
  const metadata = (sesion.metadata ?? {}) as Record<string, string | undefined>
  const intentoId = Number(metadata.intento_id)
  if (!Number.isSafeInteger(intentoId) || intentoId <= 0 || !evento.account) return null
  const { data, error } = await admin
    .from('pagos_en_linea')
    .select('id, fraccionamiento_id, domicilio_id, cuenta_id, sesion_id, estado')
    .eq('id', intentoId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  if (data.cuenta_id !== evento.account) {
    console.warn(`Webhook de Stripe ${evento.id}: la cuenta ${evento.account} no es la del intento ${intentoId}; se ignora.`)
    return null
  }
  if (data.sesion_id && data.sesion_id !== sesion.id) {
    console.warn(`Webhook de Stripe ${evento.id}: la sesión no es la del intento ${intentoId}; se ignora.`)
    return null
  }
  return data
}

async function sesionCompletada(evento: EventoStripe, deps: DependenciasWebhook): Promise<void> {
  const sesion = evento.data.object
  if (sesion.payment_status !== 'paid') return
  const admin = deps.admin()
  const intento = await intentoDelEvento(evento, admin)
  if (!intento) return
  await registrarIntentoPagado(admin, intento, idPaymentIntent(sesion.payment_intent), deps)
}

async function sesionExpirada(evento: EventoStripe, deps: DependenciasWebhook): Promise<void> {
  const admin = deps.admin()
  const intento = await intentoDelEvento(evento, admin)
  if (!intento) return
  // Solo un intento abierto expira: uno ya pagado o en revisar no retrocede.
  const { error } = await admin
    .from('pagos_en_linea')
    .update({ estado: 'expirado' })
    .eq('id', intento.id)
    .eq('estado', 'abierto')
  if (error) throw new Error(error.message)
}

async function cuentaActualizada(evento: EventoStripe, deps: DependenciasWebhook): Promise<void> {
  const cuenta = evento.data.object
  const cuentaId = typeof cuenta.id === 'string' ? cuenta.id : evento.account
  if (!cuentaId) return
  const { error } = await deps
    .admin()
    .from('stripe_cuentas')
    .update({ cobros_habilitados: cuenta.charges_enabled === true })
    .eq('cuenta_id', cuentaId)
  if (error) throw new Error(error.message)
}

/** La cuenta revocó a WEADMI: se borran sus filas `vinculada`; las `creada` (cuentas de la plataforma) se conservan. */
async function cuentaDesautorizada(evento: EventoStripe, deps: DependenciasWebhook): Promise<void> {
  if (!evento.account) return
  const { error } = await deps
    .admin()
    .from('stripe_cuentas')
    .delete()
    .eq('cuenta_id', evento.account)
    .eq('origen', 'vinculada')
  if (error) throw new Error(error.message)
}
