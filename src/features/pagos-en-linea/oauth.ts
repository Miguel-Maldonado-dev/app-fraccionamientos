import 'server-only'
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { origenPeticion } from '@/lib/http/origen-peticion'
import { basePublica } from './cuentas-stripe'

export type OrigenOAuth = 'consola' | 'admin' | 'invitacion'
export type EstadoOAuth = { fid: number; origen: OrigenOAuth; nonce: string; invitacionId?: number; exp: number }

export const COOKIE_NONCE = 'stripe_oauth_nonce'
const VIGENCIA_MS = 30 * 60 * 1000
const ORIGENES: OrigenOAuth[] = ['consola', 'admin', 'invitacion']

export function configOAuth(): { clientId: string; secreto: string } {
  const clientId = process.env.STRIPE_CONNECT_CLIENT_ID?.trim()
  const secreto = process.env.STRIPE_OAUTH_STATE_SECRET?.trim()
  if (!clientId) throw new Error('Falta STRIPE_CONNECT_CLIENT_ID')
  if (!secreto) throw new Error('Falta STRIPE_OAUTH_STATE_SECRET')
  return { clientId, secreto }
}

/** true si están las dos variables de OAuth; sin ellas no se puede conectar una cuenta existente. */
export function oauthConfigurado(): boolean {
  return Boolean(process.env.STRIPE_CONNECT_CLIENT_ID?.trim() && process.env.STRIPE_OAUTH_STATE_SECRET?.trim())
}

const firma = (payload: string, secreto: string) => createHmac('sha256', secreto).update(payload).digest('base64url')

export function firmarEstado(e: Omit<EstadoOAuth, 'exp'>, ahora: number = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ ...e, exp: ahora + VIGENCIA_MS })).toString('base64url')
  return `${payload}.${firma(payload, configOAuth().secreto)}`
}

export function verificarEstado(state: string, ahora: number = Date.now()): EstadoOAuth | null {
  try {
    const partes = state.split('.')
    if (partes.length !== 2) return null
    const [payload, f] = partes
    const esperada = Buffer.from(firma(payload, configOAuth().secreto))
    const recibida = Buffer.from(f)
    if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return null
    const e = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as EstadoOAuth
    if (
      !Number.isInteger(e.fid) ||
      !ORIGENES.includes(e.origen) ||
      typeof e.nonce !== 'string' ||
      typeof e.exp !== 'number' ||
      (e.invitacionId !== undefined && !Number.isInteger(e.invitacionId))
    )
      return null
    if (ahora > e.exp) return null
    return e
  } catch {
    return null
  }
}

export function urlAutorizacion(state: string, redirectUri: string): string {
  const q = new URLSearchParams({
    response_type: 'code',
    client_id: configOAuth().clientId,
    scope: 'read_write',
    state,
    redirect_uri: redirectUri,
  })
  return `https://connect.stripe.com/oauth/authorize?${q.toString()}`
}

export const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex')
export const nuevoToken = (): string => randomBytes(32).toString('base64url')

/** Genera el nonce, lo deja en una cookie httpOnly y devuelve la URL de autorización de Stripe. */
export async function iniciarOAuth(fid: number, origen: OrigenOAuth, invitacionId?: number): Promise<string> {
  const nonce = nuevoToken()
  const redirectUri = `${basePublica(await origenPeticion())}/api/stripe/oauth/callback`
  const state = firmarEstado({ fid, origen, nonce, ...(invitacionId !== undefined ? { invitacionId } : {}) })
  const url = urlAutorizacion(state, redirectUri)
  const jar = await cookies()
  jar.set(COOKIE_NONCE, nonce, {
    httpOnly: true,
    sameSite: 'lax',
    secure: !redirectUri.startsWith('http://localhost'),
    path: '/api/stripe/oauth',
    maxAge: 1800,
  })
  return url
}
