import { z } from 'zod'
import { fail } from '@/lib/action-result'

/** Topes por domicilio que fija el super admin para cada fraccionamiento. */
export type LimitesDomicilio = { maxResidentes: number; maxTarjetas: number; maxControles: number }

export const LIMITES_DEFAULT: LimitesDomicilio = { maxResidentes: 5, maxTarjetas: 5, maxControles: 2 }

const MSG_LIMITE = 'Debe ser un número entre 1 y 50'
const limite = z.number({ error: MSG_LIMITE }).int(MSG_LIMITE).min(1, MSG_LIMITE).max(50, MSG_LIMITE)

export const limitesDomicilioSchema = z.object({ maxResidentes: limite, maxTarjetas: limite, maxControles: limite })

export const MSG_LIMITES_GUARDADOS = 'Límites por domicilio guardados correctamente.'

const PREFIJO_TOPE = 'Este domicilio ya tiene el máximo de '

/**
 * Mensaje para el usuario cuando la base rechaza un alta por el tope del domicilio (trigger, P0001).
 * Cualquier otro error devuelve null para no filtrar detalles de la base.
 */
export function mensajeTope(error: { code?: string; message?: string } | null | undefined): string | null {
  if (error?.code === 'P0001' && error.message?.startsWith(PREFIJO_TOPE)) return error.message
  return null
}

/** Tope (N) del mensaje del trigger, o null si el error no es de tope. */
export function topeDelError(error: { code?: string; message?: string } | null | undefined): number | null {
  const msg = mensajeTope(error)
  const m = msg ? /\((\d+)\)\.?$/.exec(msg) : null
  return m ? Number(m[1]) : null
}

/** Aviso cuando el residente se guardó pero su teléfono de acceso no cupo en el tope del domicilio. */
export const msgTelefonoOmitido = (max: number) =>
  `Residente guardado; no se registró su teléfono de acceso porque el domicilio llegó al máximo (${max}).`

/** Error de un alta: el tope del domicilio llega al usuario; cualquier otro error de la base se lanza. */
export function falloDeAlta(error: { code?: string; message: string }): { ok: false; error: string } {
  const tope = mensajeTope(error)
  if (tope) return fail(tope)
  throw new Error(error.message)
}

/** Texto "N de M" para las secciones del domicilio; en o sobre el tope agrega "(máximo alcanzado)". */
export function textoConteo(total: number, max: number): string {
  return total >= max ? `${total} de ${max} (máximo alcanzado)` : `${total} de ${max}`
}

/** Domicilios por fraccionamiento: tope por defecto y rango que acepta la base. */
export const MAX_DOMICILIOS_DEFAULT = 150
export const MAX_DOMICILIOS_TOPE = 10000

const PREFIJO_TOPE_DOMICILIOS = 'Este fraccionamiento ya tiene el máximo de domicilios'

/** Mensaje del trigger cuando el fraccionamiento llegó a su tope de domicilios; si no, null. */
export function mensajeTopeDomicilios(error: { code?: string; message?: string } | null | undefined): string | null {
  if (error?.code === 'P0001' && error.message?.startsWith(PREFIJO_TOPE_DOMICILIOS)) return error.message
  return null
}

export const msgTopeDomicilios = (max: number) => `${PREFIJO_TOPE_DOMICILIOS} (${max}).`
