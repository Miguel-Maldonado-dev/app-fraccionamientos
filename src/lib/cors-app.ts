/**
 * CORS de `/api/app/*` para la PWA de residentes. Solo el origen exacto de `APP_WEB_ORIGIN`
 * (variable del servidor) recibe encabezados; sin la variable, ningún origen.
 */
const ENCABEZADOS_PERMITIDOS = 'Authorization, Content-Type, X-Device-Id, X-Device-Name, X-Idempotency-Key'
const METODOS_PERMITIDOS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS'

/** Origen configurado (sin barra final) o `null` si falta o no es una URL válida. */
export function origenWebApp(): string | null {
  const valor = process.env.APP_WEB_ORIGIN?.trim()
  if (!valor) return null
  try {
    const { origin } = new URL(valor)
    return origin === 'null' ? null : origin
  } catch {
    return null
  }
}

export const esRutaApp = (pathname: string) => pathname.startsWith('/api/app/')

/** Encabezados CORS para ese `Origin`; vacío si no es el permitido. */
export function encabezadosCors(origen: string | null): Record<string, string> {
  const permitido = origenWebApp()
  const base = { Vary: 'Origin' }
  if (!permitido || origen !== permitido) return base
  return {
    ...base,
    'Access-Control-Allow-Origin': permitido,
    'Access-Control-Allow-Methods': METODOS_PERMITIDOS,
    'Access-Control-Allow-Headers': ENCABEZADOS_PERMITIDOS,
    'Access-Control-Max-Age': '86400',
  }
}

/** Respuesta al preflight `OPTIONS`. */
export function respuestaPreflight(request: Request): Response {
  return new Response(null, { status: 204, headers: encabezadosCors(request.headers.get('origin')) })
}

/** Agrega los encabezados CORS a una respuesta ya construida. */
export function conCors<T extends Response>(request: Request, response: T): T {
  for (const [k, v] of Object.entries(encabezadosCors(request.headers.get('origin')))) {
    if (k === 'Vary') response.headers.append('Vary', v)
    else response.headers.set(k, v)
  }
  return response
}
