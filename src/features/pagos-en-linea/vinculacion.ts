import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { MSG_YA_CONECTADO } from './cuentas'
import { hashToken, verificarEstado, type OrigenOAuth } from './oauth'

export type DependenciasVinculacion = {
  admin: () => SupabaseClient<Database>
  canjear: (code: string) => Promise<string>
  leerCuenta: (id: string) => Promise<{ country: string | null; default_currency: string | null; charges_enabled: boolean }>
  revocar: (id: string) => Promise<void>
}

export type CodigoRegreso = 'conectada' | 'cancelado' | 'invalido' | 'no_mx' | 'creada_otro' | 'ya_conectado'
export type ResultadoRegreso = { destino: OrigenOAuth | null; fid: number | null; codigo: CodigoRegreso; ok: boolean }

type Params = { code?: string; error?: string; state?: string; cookieNonce?: string }

/**
 * Regreso de OAuth (spec §4.3). El candado contra doble uso se toma ANTES de canjear el código,
 * porque Stripe revoca la conexión si el mismo `code` se canjea dos veces.
 * Si una invitación se consumió y luego falla el canje o la validación, queda usada: hay que pedir otra.
 */
export async function procesarRegreso(p: Params, deps: DependenciasVinculacion): Promise<ResultadoRegreso> {
  const e = p.state ? verificarEstado(p.state) : null
  const destino = e?.origen ?? null
  const fid = e?.fid ?? null
  const fin = (codigo: CodigoRegreso): ResultadoRegreso => ({ destino, fid, codigo, ok: codigo === 'conectada' })

  if (p.error) return fin('cancelado')
  if (!e || !p.code) return fin('invalido')
  if (e.origen === 'invitacion') {
    if (e.invitacionId === undefined) return fin('invalido')
  } else if (!p.cookieNonce || p.cookieNonce !== e.nonce) {
    return fin('invalido')
  }

  const db = deps.admin()

  const { data: existente, error: errExistente } = await db
    .from('stripe_cuentas')
    .select('fraccionamiento_id')
    .eq('fraccionamiento_id', e.fid)
    .maybeSingle()
  if (errExistente) {
    console.error('[stripe-oauth] consulta de cuenta existente', errExistente)
    return fin('invalido')
  }
  if (existente) return fin('ya_conectado')

  // Candado contra doble uso.
  const ahora = new Date().toISOString()
  if (e.origen === 'invitacion') {
    const { data, error } = await db
      .from('stripe_invitaciones')
      .update({ usada_at: ahora })
      .eq('id', e.invitacionId!)
      .eq('fraccionamiento_id', e.fid)
      .is('usada_at', null)
      .gt('expira_at', ahora)
      .select('id')
    if (error || !data || data.length === 0) return fin('invalido')
  } else {
    const { error } = await db.from('stripe_invitaciones').insert({
      fraccionamiento_id: e.fid,
      token_hash: hashToken('nonce:' + e.nonce),
      usada_at: ahora,
      expira_at: ahora,
    })
    if (error) return fin('invalido')
  }

  let cuentaId: string
  try {
    cuentaId = await deps.canjear(p.code)
  } catch (err) {
    console.error('[stripe-oauth] canje del código', err)
    return fin('invalido')
  }

  // Revoca solo si ningún fraccionamiento tiene esa cuenta vinculada.
  const revocarSiNoCompartida = async () => {
    try {
      const { count, error } = await db
        .from('stripe_cuentas')
        .select('fraccionamiento_id', { count: 'exact', head: true })
        .eq('cuenta_id', cuentaId)
        .eq('origen', 'vinculada')
      if (error) throw error
      if (!count) await deps.revocar(cuentaId)
    } catch (err) {
      console.error('[stripe-oauth] revocación', err)
    }
  }

  let cuenta: Awaited<ReturnType<DependenciasVinculacion['leerCuenta']>>
  try {
    cuenta = await deps.leerCuenta(cuentaId)
  } catch (err) {
    console.error('[stripe-oauth] lectura de cuenta', err)
    await revocarSiNoCompartida()
    return fin('invalido')
  }

  const { data: creada, error: errCreada } = await db
    .from('stripe_cuentas')
    .select('fraccionamiento_id')
    .eq('cuenta_id', cuentaId)
    .eq('origen', 'creada')
    .limit(1)
  if (errCreada) {
    console.error('[stripe-oauth] consulta de cuenta creada', errCreada)
    await revocarSiNoCompartida()
    return fin('invalido')
  }
  if (creada && creada.length > 0) return fin('creada_otro')

  if (cuenta.country !== 'MX' || cuenta.default_currency !== 'mxn') {
    await revocarSiNoCompartida()
    return fin('no_mx')
  }

  const { error: errRpc } = await db.rpc('vincular_cuenta_stripe_admin', {
    p_fraccionamiento_id: e.fid,
    p_cuenta_id: cuentaId,
    p_cobros: cuenta.charges_enabled,
  })
  if (errRpc) {
    if (errRpc.code === '23505') {
      // Distingue el origen del 23505 volviendo a consultar (trigger de cuenta creada vs. carrera por la PK).
      const { data: otras, error: e1 } = await db
        .from('stripe_cuentas')
        .select('fraccionamiento_id')
        .eq('cuenta_id', cuentaId)
        .eq('origen', 'creada')
      if (!e1 && otras?.some((f) => f.fraccionamiento_id !== e.fid)) return fin('creada_otro')
      const { data: propia, error: e2 } = await db
        .from('stripe_cuentas')
        .select('fraccionamiento_id')
        .eq('fraccionamiento_id', e.fid)
        .maybeSingle()
      await revocarSiNoCompartida()
      if (!e2 && propia) return fin('ya_conectado')
      console.error('[stripe-oauth] 23505 inesperado en alta vinculada', errRpc)
      return fin('invalido')
    }
    await revocarSiNoCompartida()
    if (errRpc.message?.includes(MSG_YA_CONECTADO)) return fin('ya_conectado')
    console.error('[stripe-oauth] alta de cuenta vinculada', errRpc)
    return fin('invalido')
  }
  return fin('conectada')
}

export function destinoRedireccion(r: ResultadoRegreso): string {
  const sufijo = `&ok=${r.ok ? 1 : 0}&msg=${r.codigo}`
  if (r.destino === 'consola' && r.fid !== null) return `/admin/fraccionamientos/${r.fid}?tab=cobro&stripe=oauth${sufijo}`
  if (r.destino === 'admin') return `/configuracion?tab=reglas&stripe=oauth${sufijo}`
  return `/stripe/conectar/resultado?stripe=oauth${sufijo}`
}

/** Resultado ante una excepción no prevista: vuelve al origen del state si es verificable. */
export function resultadoFallido(state?: string): ResultadoRegreso {
  const e = state ? verificarEstado(state) : null
  return { destino: e?.origen ?? null, fid: e?.fid ?? null, codigo: 'invalido', ok: false }
}

/** Ejecuta el regreso sin dejar escapar excepciones (nunca un 500 crudo). */
export async function regresoSeguro(p: Params, deps: DependenciasVinculacion): Promise<ResultadoRegreso> {
  try {
    return await procesarRegreso(p, deps)
  } catch (err) {
    console.error('[stripe-oauth] error inesperado', err instanceof Error ? err.message : 'desconocido')
    return resultadoFallido(p.state)
  }
}
