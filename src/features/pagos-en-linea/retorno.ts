import { origenWebApp } from '@/lib/cors-app'

/**
 * Dirección de regreso a la app tras pagar: la app manda la suya (`weadmi://…` en la app instalada,
 * `exp://…` en Expo Go) o, en la PWA, una URL del origen exacto de `APP_WEB_ORIGIN` (https; http solo
 * fuera de producción, para probar en local). Sin esa variable no se acepta ninguna URL web, para que la página pública no redirija a cualquier sitio.
 */
const RETORNO_APP = /^(weadmi|exp|exps):\/\/[^\s"'<>]{0,250}$/
const RETORNO_WEB = /^https?:\/\/[^\s"'<>\\]{1,300}$/

function esRetornoWeb(valor: string): boolean {
  const permitido = origenWebApp()
  // En producción solo https; en desarrollo se admite el origen http de `expo start --web`.
  const esquemaOk = permitido?.startsWith('https://') || (process.env.NODE_ENV !== 'production' && permitido?.startsWith('http://'))
  if (!permitido || !esquemaOk || !RETORNO_WEB.test(valor)) return false
  try {
    const url = new URL(valor)
    return url.origin === permitido && !url.username && !url.password
  } catch {
    return false
  }
}

export function retornoValido(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  return RETORNO_APP.test(valor) || esRetornoWeb(valor) ? valor : null
}
