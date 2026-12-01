'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runAction, runSuperAdminEstrictoAction } from '@/lib/auth/run-action'
import { ROLES } from '@/lib/constants'
import { clienteStripe } from '@/lib/stripe/cliente'
import { createClient } from '@/lib/supabase/server'
import type { Tarifa } from './calculo'
import { esComisionACargo, MSG_STRIPE_ERROR } from './cuentas'
import { basePublica, rutaRetornoStripe, sincronizarCuentaStripe } from './cuentas-stripe'

const MSG_SIN_CUENTA = 'El fraccionamiento no tiene una cuenta de Stripe conectada.'
const MSG_COMISION = 'Elige quién paga la comisión.'
const MSG_TARIFA = 'Captura un porcentaje entre 0 y 100 y un monto fijo entre 0 y 1,000.'

const revalidarConsola = (fid: number) => revalidatePath(`/admin/fraccionamientos/${fid}`)

async function origenPeticion(): Promise<string | null> {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  if (!host) return null
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')
  return `${proto}://${host}`
}

/**
 * Consola (solo super admin estricto, como la tarifa): crea la cuenta Standard (MX) si no existe y genera un enlace de alta nuevo (caduca y es
 * de un solo uso, por eso se regenera cada vez). `return_url` y `refresh_url` vuelven a esta pantalla.
 */
export async function generarEnlaceAltaStripe(fraccionamientoId: number): Promise<ActionResult<{ url: string }>> {
  return runSuperAdminEstrictoAction(async () => {
    const supabase = await createClient()
    const { data: fila, error } = await supabase
      .from('stripe_cuentas')
      .select('cuenta_id')
      .eq('fraccionamiento_id', fraccionamientoId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    const base = basePublica(await origenPeticion())
    const stripe = clienteStripe()
    let cuentaId = fila?.cuenta_id ?? null
    try {
      if (!cuentaId) {
        // Stripe ya no permite crear cuentas conectadas con Accounts v1 en plataformas nuevas: se crea
        // con v2 el equivalente a una cuenta Standard (panel completo; comisiones y pérdidas no las paga
        // la plataforma). El resto (enlace de alta, charges_enabled, account.updated, cobro directo)
        // sigue funcionando con v1 sobre la misma cuenta.
        const cuenta = await stripe.v2.core.accounts.create({
          identity: { country: 'mx' },
          dashboard: 'full',
          defaults: { currency: 'mxn', responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' } },
          configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
          metadata: { fraccionamiento_id: String(fraccionamientoId) },
        })
        const { error: e } = await supabase
          .from('stripe_cuentas')
          .insert({ fraccionamiento_id: fraccionamientoId, cuenta_id: cuenta.id })
        if (e) {
          if (e.code === '23503') return fail('El fraccionamiento ya no existe. Recarga la página.')
          throw new Error(e.message)
        }
        cuentaId = cuenta.id
      }
      const url = `${base}${rutaRetornoStripe(fraccionamientoId)}`
      const enlace = await stripe.accountLinks.create({
        account: cuentaId,
        type: 'account_onboarding',
        return_url: `${url}&stripe=retorno`,
        refresh_url: `${url}&stripe=refrescar`,
      })
      revalidarConsola(fraccionamientoId)
      return ok({ url: enlace.url })
    } catch (e) {
      if (esErrorStripe(e)) {
        console.error(e)
        return fail(MSG_STRIPE_ERROR)
      }
      throw e
    }
  })
}

/** Consola: vuelve a leer `charges_enabled` en Stripe. */
export async function actualizarEstadoStripe(fraccionamientoId: number): Promise<ActionResult<{ activa: boolean }>> {
  return runSuperAdminEstrictoAction(async () => {
    const supabase = await createClient()
    try {
      const habilitados = await sincronizarCuentaStripe(supabase, fraccionamientoId)
      if (habilitados === null) return fail(MSG_SIN_CUENTA)
      revalidarConsola(fraccionamientoId)
      return ok({ activa: habilitados })
    } catch (e) {
      if (esErrorStripe(e)) {
        console.error(e)
        return fail(MSG_STRIPE_ERROR)
      }
      throw e
    }
  })
}

/** Consola: borra la fila; la cuenta de Stripe no se toca. */
export async function desconectarStripe(fraccionamientoId: number): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    const supabase = await createClient()
    const { error } = await supabase.from('stripe_cuentas').delete().eq('fraccionamiento_id', fraccionamientoId)
    if (error) throw new Error(error.message)
    revalidarConsola(fraccionamientoId)
    return ok(undefined)
  })
}

async function guardarComisionEn(fraccionamientoId: number, valor: unknown): Promise<ActionResult> {
  if (!esComisionACargo(valor)) return fail(MSG_COMISION)
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('stripe_cuentas')
    .update({ comision_a_cargo: valor })
    .eq('fraccionamiento_id', fraccionamientoId)
    .select('fraccionamiento_id')
  if (error) throw new Error(error.message)
  if (!data?.length) return fail(MSG_SIN_CUENTA)
  return ok(undefined)
}

/** Consola: quién paga la comisión del pago en línea. */
export async function guardarComisionConsola(fraccionamientoId: number, valor: string): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    const r = await guardarComisionEn(fraccionamientoId, valor)
    if (r.ok) revalidarConsola(fraccionamientoId)
    return r
  })
}

/** Administrador: quién paga la comisión en su fraccionamiento (RLS solo le deja cambiar esa columna). */
export async function guardarComision(valor: string): Promise<ActionResult> {
  return runAction([ROLES.ADMINISTRADOR], async (user) => {
    if (user.fraccionamientoId === null) return fail(MSG_SIN_CUENTA)
    const r = await guardarComisionEn(user.fraccionamientoId, valor)
    if (r.ok) revalidatePath('/configuracion')
    return r
  })
}

/** Super admin (soporte no): tarifa de Stripe de la plataforma. `pct` es fracción (0.036 = 3.6 %). */
export async function guardarTarifaStripe(input: Tarifa): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    const pct = Number(input?.pct)
    const fijo = Number(input?.fijo)
    if (!Number.isFinite(pct) || !Number.isFinite(fijo) || pct < 0 || pct >= 1 || fijo < 0 || fijo > 1000) {
      return fail(MSG_TARIFA)
    }
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('ajustes_plataforma')
      .update({ stripe_pct: Math.round(pct * 100000) / 100000, stripe_fijo: Math.round(fijo * 100) / 100, updated_at: new Date().toISOString() })
      .eq('id', true)
      .select('id')
    if (error) throw new Error(error.message)
    if (!data?.length) return fail('No se encontró el ajuste de la plataforma.')
    revalidatePath('/admin')
    return ok(undefined)
  })
}

function esErrorStripe(e: unknown): boolean {
  return typeof e === 'object' && e !== null && typeof (e as { type?: unknown }).type === 'string' &&
    (e as { type: string }).type.startsWith('Stripe')
}
