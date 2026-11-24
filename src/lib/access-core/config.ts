import 'server-only'
import { AccessCoreNoConfigurado } from './errores'

const URL_POR_DEFECTO = 'https://access-core-cloud.vercel.app/api/v1'

/**
 * Llave a usar: `admin` (sincronización, consola, registros) o `aperturas` (aperturas remotas de la app).
 * Cada llave tiene su propio límite de peticiones en access-core; separar las aperturas evita que una
 * sincronización grande (p. ej. una carga masiva) las bloquee.
 */
export type LlaveAccessCore = 'admin' | 'aperturas'

/** Lee la configuración al llamar, nunca al cargar el módulo. */
export function leerConfig(llave: LlaveAccessCore = 'admin'): { url: string; apiKey: string } {
  // Sin llave propia de aperturas se usa la de administración (mismo comportamiento que antes).
  const apiKey =
    (llave === 'aperturas' ? process.env.ACCESS_CORE_API_KEY_APERTURAS : undefined) || process.env.ACCESS_CORE_API_KEY
  if (!apiKey) throw new AccessCoreNoConfigurado()
  const url = (process.env.ACCESS_CORE_API_URL || URL_POR_DEFECTO).replace(/\/+$/, '')
  return { url, apiKey }
}
