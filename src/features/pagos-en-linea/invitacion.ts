import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { hashToken } from './oauth'

export type InvitacionVigente =
  | { estado: 'ok'; invitacionId: number; fraccionamientoId: number; nombre: string }
  | { estado: 'invalida' }
  | { estado: 'ya_conectado' }

/** Valida el token de una invitación (hash, vigente, sin usar) y que el fraccionamiento aún no tenga cuenta. */
export async function validarInvitacion(token: string): Promise<InvitacionVigente> {
  const db = createAdminClient()
  const { data: inv, error } = await db
    .from('stripe_invitaciones')
    .select('id, fraccionamiento_id, expira_at, usada_at')
    .eq('token_hash', hashToken(token))
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!inv || inv.usada_at !== null || new Date(inv.expira_at).getTime() <= Date.now()) return { estado: 'invalida' }

  const [{ data: cuenta, error: eCuenta }, { data: frac, error: eFrac }] = await Promise.all([
    db.from('stripe_cuentas').select('cuenta_id').eq('fraccionamiento_id', inv.fraccionamiento_id).maybeSingle(),
    db.from('fraccionamientos').select('nombre').eq('id', inv.fraccionamiento_id).maybeSingle(),
  ])
  if (eCuenta) throw new Error(eCuenta.message)
  if (eFrac) throw new Error(eFrac.message)
  if (!frac) return { estado: 'invalida' }
  if (cuenta) return { estado: 'ya_conectado' }
  return { estado: 'ok', invitacionId: inv.id, fraccionamientoId: inv.fraccionamiento_id, nombre: frac.nombre }
}
