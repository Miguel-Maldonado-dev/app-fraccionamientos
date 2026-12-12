import {
  MSG_CUENTA_CONECTADA,
  MSG_CUENTA_CREADA_OTRO,
  MSG_CUENTA_NO_MX,
  MSG_OAUTH_CANCELADO,
  MSG_YA_CONECTADO,
} from './cuentas'

export const MSG_OAUTH_INVALIDO = 'No se pudo conectar la cuenta de Stripe. Intenta de nuevo.'

const MENSAJES: Record<string, string> = {
  conectada: MSG_CUENTA_CONECTADA,
  cancelado: MSG_OAUTH_CANCELADO,
  invalido: MSG_OAUTH_INVALIDO,
  no_mx: MSG_CUENTA_NO_MX,
  creada_otro: MSG_CUENTA_CREADA_OTRO,
  ya_conectado: MSG_YA_CONECTADO,
}

/** Traduce el código `msg` de la ruta de regreso de OAuth; un código desconocido se trata como inválido. */
export const mensajeOAuth = (codigo: string | undefined): string => (codigo && MENSAJES[codigo]) || MSG_OAUTH_INVALIDO

/** Lee `?stripe=oauth&ok=&msg=` de los parámetros de una página; null si no es un regreso de OAuth. */
export function avisoOAuth(sp: Record<string, string | string[] | undefined>): { ok: boolean; mensaje: string } | null {
  const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)
  if (uno(sp.stripe) !== 'oauth') return null
  return { ok: uno(sp.ok) === '1', mensaje: mensajeOAuth(uno(sp.msg)) }
}
