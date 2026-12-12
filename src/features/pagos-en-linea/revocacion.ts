import 'server-only'
import { clienteStripe } from '@/lib/stripe/cliente'
import { configOAuth } from './oauth'

/** Revoca el permiso OAuth de WEADMI sobre una cuenta Standard vinculada (`oauth.deauthorize`). */
export async function revocarAutorizacion(cuentaId: string): Promise<void> {
  await clienteStripe().oauth.deauthorize({ client_id: configOAuth().clientId, stripe_user_id: cuentaId })
}

/** Stripe responde con un error de OAuth cuando la cuenta ya no tiene autorizada a la plataforma. */
export function yaNoAutorizada(err: unknown): boolean {
  const e = err as { code?: unknown; message?: unknown } | null
  const codigo = typeof e?.code === 'string' ? e.code : ''
  const mensaje = typeof e?.message === 'string' ? e.message : ''
  return (
    ['invalid_client', 'oauth_not_authorized', 'account_invalid'].includes(codigo) ||
    /not connected|no longer|not authorized|invalid_client/i.test(mensaje)
  )
}
