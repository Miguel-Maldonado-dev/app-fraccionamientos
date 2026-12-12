'use server'

import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runAction, runSuperAdminEstrictoAction } from '@/lib/auth/run-action'
import { ROLES } from '@/lib/constants'
import { clienteStripe } from '@/lib/stripe/cliente'
import { origenPeticion } from '@/lib/http/origen-peticion'
import { getTenantContext } from '@/lib/auth/tenant-context'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { Tarifa } from './calculo'
import { esComisionACargo, MSG_STRIPE_ERROR, MSG_YA_CONECTADO } from './cuentas'
import { hashToken, iniciarOAuth, nuevoToken, oauthConfigurado } from './oauth'
import { revocarAutorizacion, yaNoAutorizada } from './revocacion'
import { basePublica, rutaRetornoStripe, sincronizarCuentaStripe } from './cuentas-stripe'

const MSG_AVISO_REVOCACION = 'Se desconectó, pero no se pudo revocar el permiso en Stripe. Revócalo desde el dashboard de Stripe.'
const MSG_SIN_CUENTA = 'El fraccionamiento no tiene una cuenta de Stripe conectada.'
const MSG_OAUTH_SIN_CONFIG_CONSOLA =
  'Falta configurar en el servidor STRIPE_CONNECT_CLIENT_ID y STRIPE_OAUTH_STATE_SECRET para conectar cuentas existentes.'
const MSG_OAUTH_SIN_CONFIG_ADMIN =
  'La conexión con cuentas de Stripe existentes aún no está disponible. Usa "Crear cuenta nueva" o contacta a WEADMI.'
const MSG_SIN_FRACCIONAMIENTO = 'No se encontró tu fraccionamiento.'
const VIGENCIA_INVITACION_MS = 7 * 24 * 60 * 60 * 1000
const MSG_COMISION = 'Elige quién paga la comisión.'
const MSG_TARIFA = 'Captura un porcentaje entre 0 y 100 y un monto fijo entre 0 y 1,000.'

const revalidarConsola = (fid: number) => revalidatePath(`/admin/fraccionamientos/${fid}`)

type ClienteDb = Awaited<ReturnType<typeof createClient>>

/**
 * Lógica común de alta: crea la cuenta Standard (MX) si `cuentaId` es null (insertando la fila 'creada' con `escritor`)
 * y genera un enlace de alta nuevo (caduca y es de un solo uso, por eso se regenera cada vez). Función interna, no exportada.
 */
async function altaStripe(args: {
  escritor: () => ClienteDb
  fraccionamientoId: number
  cuentaId: string | null
  rutaRetorno: string
  separador: '?' | '&'
  revalidar: string
}): Promise<ActionResult<{ url: string }>> {
  const { escritor, fraccionamientoId, rutaRetorno, separador, revalidar } = args
  const base = basePublica(await origenPeticion())
  const stripe = clienteStripe()
  let cuentaId = args.cuentaId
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
      const { error: e } = await escritor()
        .from('stripe_cuentas')
        .insert({ fraccionamiento_id: fraccionamientoId, cuenta_id: cuenta.id, origen: 'creada' })
      if (e) {
        if (e.code === '23503') return fail('El fraccionamiento ya no existe. Recarga la página.')
        throw new Error(e.message)
      }
      cuentaId = cuenta.id
    }
    const url = `${base}${rutaRetorno}`
    const enlace = await stripe.accountLinks.create({
      account: cuentaId,
      type: 'account_onboarding',
      return_url: `${url}${separador}stripe=retorno`,
      refresh_url: `${url}${separador}stripe=refrescar`,
    })
    revalidatePath(revalidar)
    return ok({ url: enlace.url })
  } catch (e) {
    if (esErrorStripe(e)) {
      console.error(e)
      return fail(MSG_STRIPE_ERROR)
    }
    throw e
  }
}

/** Consola (solo super admin estricto, como la tarifa): crea la cuenta si no existe y genera el enlace de alta; vuelve a esta pantalla. */
export async function generarEnlaceAltaStripe(fraccionamientoId: number): Promise<ActionResult<{ url: string }>> {
  return runSuperAdminEstrictoAction(async () => {
    const supabase = await createClient()
    const { data: fila, error } = await supabase
      .from('stripe_cuentas')
      .select('cuenta_id, origen')
      .eq('fraccionamiento_id', fraccionamientoId)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (fila?.origen === 'vinculada') {
      return fail('Esta cuenta está vinculada: su alta se administra desde la cuenta de Stripe del dueño.')
    }
    return altaStripe({
      escritor: () => supabase,
      fraccionamientoId,
      cuentaId: fila?.cuenta_id ?? null,
      rutaRetorno: rutaRetornoStripe(fraccionamientoId),
      separador: '&',
      revalidar: `/admin/fraccionamientos/${fraccionamientoId}`,
    })
  })
}

/** Consola: inicia el OAuth de Connect para vincular una cuenta existente desde la sesión actual. */
export async function conectarCuentaExistenteConsola(fraccionamientoId: number): Promise<ActionResult<{ url: string }>> {
  return runSuperAdminEstrictoAction(async () => {
    if (!oauthConfigurado()) return fail(MSG_OAUTH_SIN_CONFIG_CONSOLA)
    return ok({ url: await iniciarOAuth(fraccionamientoId, 'consola') })
  })
}

/** Consola: genera la invitación para el dueño de la cuenta; la vigente anterior queda invalidada. */
export async function generarInvitacionStripe(
  fraccionamientoId: number,
): Promise<ActionResult<{ url: string; expira: string }>> {
  return runSuperAdminEstrictoAction(async (admin) => {
    const db = createAdminClient()
    const token = nuevoToken()
    const ahora = new Date()
    const expira = new Date(ahora.getTime() + VIGENCIA_INVITACION_MS).toISOString()
    // Filtra por usada_at nulo: la ruta de regreso también deja filas "nonce" ya usadas.
    const { error: eInv } = await db
      .from('stripe_invitaciones')
      .update({ usada_at: ahora.toISOString() })
      .eq('fraccionamiento_id', fraccionamientoId)
      .is('usada_at', null)
    if (eInv) throw new Error(eInv.message)
    const { error } = await db.from('stripe_invitaciones').insert({
      fraccionamiento_id: fraccionamientoId,
      token_hash: hashToken(token),
      creada_por: admin.id,
      expira_at: expira,
    })
    if (error) {
      if (error.code === '23503') return fail('El fraccionamiento ya no existe. Recarga la página.')
      throw new Error(error.message)
    }
    const base = basePublica(await origenPeticion())
    return ok({ url: `${base}/stripe/conectar/${token}`, expira })
  })
}

async function fraccionamientoDelAdmin(): Promise<number | null> {
  const ctx = await getTenantContext()
  return ctx?.fraccionamiento?.id ?? null
}

/** Administrador: vincula su propia cuenta existente (OAuth) mientras su fraccionamiento no tenga cuenta. */
export async function conectarCuentaExistenteAdmin(): Promise<ActionResult<{ url: string }>> {
  return runAction([ROLES.ADMINISTRADOR], async () => {
    const fid = await fraccionamientoDelAdmin()
    if (fid === null) return fail(MSG_SIN_FRACCIONAMIENTO)
    const supabase = await createClient()
    const { data: fila, error } = await supabase
      .from('stripe_cuentas')
      .select('cuenta_id')
      .eq('fraccionamiento_id', fid)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (fila) return fail(MSG_YA_CONECTADO)
    if (!oauthConfigurado()) return fail(MSG_OAUTH_SIN_CONFIG_ADMIN)
    return ok({ url: await iniciarOAuth(fid, 'admin') })
  })
}

/** Administrador: crea una cuenta nueva (o continúa un alta pendiente). La fila 'creada' la inserta el servidor con service role. */
export async function crearCuentaAdmin(): Promise<ActionResult<{ url: string }>> {
  return runAction([ROLES.ADMINISTRADOR], async () => {
    const fid = await fraccionamientoDelAdmin()
    if (fid === null) return fail(MSG_SIN_FRACCIONAMIENTO)
    const supabase = await createClient()
    const { data: fila, error } = await supabase
      .from('stripe_cuentas')
      .select('cuenta_id, origen, cobros_habilitados')
      .eq('fraccionamiento_id', fid)
      .maybeSingle()
    if (error) throw new Error(error.message)
    if (fila && (fila.origen !== 'creada' || fila.cobros_habilitados)) return fail(MSG_YA_CONECTADO)
    return altaStripe({
      escritor: createAdminClient,
      fraccionamientoId: fid,
      cuentaId: fila?.cuenta_id ?? null,
      rutaRetorno: '/configuracion?tab=reglas',
      separador: '&',
      revalidar: '/configuracion',
    })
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

/** Administrador: vuelve a leer en Stripe si su cuenta ya puede cobrar (la RLS no le deja escribir la fila). */
export async function actualizarEstadoStripeAdmin(): Promise<ActionResult<{ activa: boolean }>> {
  return runAction([ROLES.ADMINISTRADOR], async () => {
    const fid = await fraccionamientoDelAdmin()
    if (fid === null) return fail(MSG_SIN_CUENTA)
    try {
      const habilitados = await sincronizarCuentaStripe(createAdminClient(), fid)
      if (habilitados === null) return fail(MSG_SIN_CUENTA)
      revalidatePath('/configuracion')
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

/**
 * Consola: borra la fila. Si era `vinculada` y ya ningún fraccionamiento usa esa cuenta, revoca el permiso OAuth.
 * Decisión: la desconexión en WEADMI es lo que importa; la fila ya se borró, así que si Stripe falla al revocar
 * (que no sea "ya no estaba autorizada", que se ignora) solo se registra el error y se devuelve ok.
 * Las cuentas `creada` no tocan Stripe.
 */
export async function desconectarStripe(fraccionamientoId: number): Promise<ActionResult<{ aviso?: string }>> {
  return runSuperAdminEstrictoAction(async () => {
    const supabase = await createClient()
    const { data: fila, error: errLeer } = await supabase
      .from('stripe_cuentas')
      .select('cuenta_id, origen')
      .eq('fraccionamiento_id', fraccionamientoId)
      .maybeSingle()
    if (errLeer) throw new Error(errLeer.message)
    const { error } = await supabase.from('stripe_cuentas').delete().eq('fraccionamiento_id', fraccionamientoId)
    if (error) throw new Error(error.message)
    revalidarConsola(fraccionamientoId)
    if (fila?.origen === 'vinculada') {
      try {
        // Con service role: el conteo no debe depender de RLS.
        const { count, error: errCuenta } = await createAdminClient()
          .from('stripe_cuentas')
          .select('fraccionamiento_id', { count: 'exact', head: true })
          .eq('cuenta_id', fila.cuenta_id)
        if (errCuenta) throw new Error(errCuenta.message)
        if (count === 0) await revocarAutorizacion(fila.cuenta_id)
      } catch (err) {
        if (!yaNoAutorizada(err)) {
          console.error('[stripe-oauth] revocación al desconectar', err instanceof Error ? err.message : 'desconocido')
          return ok({ aviso: MSG_AVISO_REVOCACION })
        }
      }
    }
    return ok({})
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
