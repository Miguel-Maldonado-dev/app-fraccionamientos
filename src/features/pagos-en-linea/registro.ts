import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { revalidatePath } from 'next/cache'
import { recalcularPermisosTrasPago } from '@/features/pagos/permisos'
import type { Database } from '@/lib/supabase/types'

type Cliente = SupabaseClient<Database>

/** Lo mínimo de `stripe.paymentIntents` que se usa (facilita simularlo en pruebas). */
export type PaymentIntentsStripe = {
  retrieve(
    id: string,
    params: { expand: string[] },
    opts: { stripeAccount: string },
  ): Promise<{ latest_charge?: unknown }>
}

/**
 * Comisión real que cobró Stripe (balance_transaction.fee, ya con IVA) en pesos. Si falla o aún no hay
 * balance_transaction devuelve null y la RPC usa la estimación: nunca impide registrar el pago.
 */
export async function comisionStripe(
  pagos: () => PaymentIntentsStripe,
  paymentIntent: string,
  cuentaId: string,
): Promise<number | null> {
  if (!paymentIntent || !cuentaId) return null
  try {
    const pi = await pagos().retrieve(
      paymentIntent,
      { expand: ['latest_charge.balance_transaction'] },
      { stripeAccount: cuentaId },
    )
    const cargo = pi.latest_charge as { balance_transaction?: unknown } | string | null | undefined
    const bt = typeof cargo === 'object' && cargo ? (cargo.balance_transaction as { fee?: unknown } | string | null) : null
    const fee = typeof bt === 'object' && bt ? bt.fee : null
    if (typeof fee !== 'number' || !Number.isFinite(fee)) {
      console.error(`[pagos-en-linea] ${paymentIntent} sin balance_transaction; se usa la comisión estimada`)
      return null
    }
    return Math.round(fee) / 100
  } catch (e) {
    console.error(`[pagos-en-linea] no se pudo obtener la comisión real de ${paymentIntent}; se usa la estimada`, e)
    return null
  }
}

const REINTENTOS_COMISION = 3
const ESPERA_COMISION_MS = 3000

/**
 * Guarda la comisión real en un intento ya pagado que no la tenía y ajusta su egreso (idempotente en la
 * RPC). Los errores solo van al log.
 */
export async function ajustarComision(admin: Cliente, intentoId: number, comision: number): Promise<void> {
  try {
    const { data, error } = await admin.rpc('ajustar_comision_stripe', {
      p_intento_id: intentoId,
      p_comision_stripe: comision,
    })
    if (error) throw new Error(error.message)
    const r = (data ?? {}) as { ajustado?: boolean; accion?: string; importe?: number }
    if (r.ajustado) console.info(`[pagos-en-linea] comisión del intento ${intentoId} ajustada: ${r.accion} ${r.importe ?? ''}`)
  } catch (e) {
    console.error(`[pagos-en-linea] no se pudo ajustar la comisión del intento ${intentoId}`, e)
  }
}

export type ResultadoRegistro = { estado?: string; pagos?: { pago_id: number; cuota_id: number }[]; detalle?: string | null }

/**
 * Registra un intento cuyo cobro ya confirmó Stripe (webhook o conciliación). La RPC es idempotente:
 * si el intento ya estaba pagado o en revisar, no hace nada. Con el pago registrado, recalcula permisos
 * y revalida rutas en `despues` (tras responder).
 */
export async function registrarIntentoPagado(
  admin: Cliente,
  intento: { id: number; fraccionamiento_id: number; domicilio_id: number | null; cuenta_id: string },
  paymentIntent: string,
  deps: {
    pagos: () => PaymentIntentsStripe
    despues: (tarea: () => Promise<void>) => void
    /** Espera entre reintentos de la comisión real (inyectable en pruebas). */
    esperar?: (ms: number) => Promise<void>
  },
): Promise<ResultadoRegistro> {
  const comision = await comisionStripe(deps.pagos, paymentIntent, intento.cuenta_id)
  const { data, error } = await admin.rpc('registrar_pago_en_linea', {
    p_intento_id: intento.id,
    p_payment_intent: paymentIntent,
    ...(comision === null ? {} : { p_comision_stripe: comision }),
  })
  if (error) throw new Error(error.message)
  const r = (data ?? {}) as ResultadoRegistro
  if (r.estado === 'revisar') console.warn(`Pago en línea ${intento.id} quedó en revisar: ${r.detalle ?? ''}`)
  if (r.estado !== 'pagado') return r

  const { fraccionamiento_id: fid, domicilio_id: domicilioId } = intento
  deps.despues(async () => {
    await recalcularPermisosTrasPago(admin, fid)
    try {
      if (domicilioId != null) revalidatePath(`/domicilios/${domicilioId}`)
      revalidatePath('/cuotas')
      revalidatePath('/pagos')
      revalidatePath('/movimientos')
      revalidatePath('/')
    } catch (e) {
      console.error(`No se pudieron revalidar las rutas tras el pago en línea: ${e instanceof Error ? e.message : e}`)
    }
    // Sin comisión real al registrar (Stripe aún sin balance_transaction o falló): se reintenta y se ajusta.
    if (comision === null) {
      const esperar = deps.esperar ?? ((ms: number) => new Promise<void>((res) => setTimeout(res, ms)))
      for (let i = 0; i < REINTENTOS_COMISION; i++) {
        await esperar(ESPERA_COMISION_MS)
        const real = await comisionStripe(deps.pagos, paymentIntent, intento.cuenta_id)
        if (real === null) continue
        await ajustarComision(admin, intento.id, real)
        break
      }
    }
  })
  return r
}

/** `payment_intent` de una sesión de Checkout: viene como id o como objeto expandido. */
export function idPaymentIntent(pi: unknown): string {
  return typeof pi === 'string' ? pi : ((pi as { id?: string } | null)?.id ?? '')
}
