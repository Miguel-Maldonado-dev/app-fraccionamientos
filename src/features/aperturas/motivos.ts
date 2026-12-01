/** Motivos de apertura desde caseta (spec 2026-11-30 §4.4). Claves = valores de `aperturas_remotas.motivo`. */
export const MOTIVOS_APERTURA = {
  visita: 'Visita',
  proveedor: 'Proveedor o servicio',
  paqueteria: 'Paquetería',
  emergencia: 'Emergencia',
  sin_medio: 'Residente sin tarjeta o control',
  otro: 'Otro',
} as const

export type MotivoApertura = keyof typeof MOTIVOS_APERTURA
export const NOTA_MAX = 120

export const MSG_MOTIVO = 'Elige un motivo'
export const MSG_DOMICILIO_REQUERIDO = 'Para una visita elige el domicilio'
export const MSG_NOTA_REQUERIDA = 'Escribe una nota para el motivo "Otro"'
export const MSG_NOTA_LARGA = `La nota puede tener hasta ${NOTA_MAX} caracteres`
export const MSG_SIN_TITULAR =
  'Las aperturas desde caseta aún no están configuradas. Pide al administrador de la plataforma que las active'
export const MSG_NO_DISPONIBLE = 'Este acceso no está disponible'
export const MSG_LIMITE = 'Demasiados intentos, espera un momento'
export const MSG_ERROR_APERTURA = 'No se pudo abrir, intenta de nuevo'
export const MSG_NO_ABRIO = 'No se pudo abrir'
export const MSG_DOMICILIO_INVALIDO = 'Domicilio no encontrado'

export type DatosApertura = { motivo: MotivoApertura; domicilioId: number | null; nota: string | null }

/** Valida motivo, domicilio y nota; devuelve los datos normalizados o el mensaje de error. */
export function validarApertura(
  motivo: unknown,
  domicilioId: unknown,
  nota: unknown,
): { ok: true; datos: DatosApertura } | { ok: false; error: string } {
  if (typeof motivo !== 'string' || !Object.hasOwn(MOTIVOS_APERTURA, motivo)) return { ok: false, error: MSG_MOTIVO }
  let dom: number | null = null
  if (domicilioId !== null && domicilioId !== undefined) {
    if (typeof domicilioId !== 'number' || !Number.isSafeInteger(domicilioId) || domicilioId <= 0) {
      return { ok: false, error: MSG_DOMICILIO_INVALIDO }
    }
    dom = domicilioId
  }
  const texto = typeof nota === 'string' ? nota.replace(/\s+/g, ' ').trim() : ''
  if (texto.length > NOTA_MAX) return { ok: false, error: MSG_NOTA_LARGA }
  if (motivo === 'visita' && dom === null) return { ok: false, error: MSG_DOMICILIO_REQUERIDO }
  if (motivo === 'otro' && !texto) return { ok: false, error: MSG_NOTA_REQUERIDA }
  return { ok: true, datos: { motivo: motivo as MotivoApertura, domicilioId: dom, nota: texto || null } }
}

/** "Vigilancia · {nombre}", máximo 120 caracteres. */
export function requestedByVigilancia(nombre: string | null | undefined): string {
  const limpio = (nombre ?? '').replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ').replace(/\s+/g, ' ').trim()
  return `Vigilancia · ${limpio || 'Guardia'}`.slice(0, 120).trim()
}

export const MSG_SIN_SALIDAS =
  'No hay salidas habilitadas para vigilancia. Pide al administrador de la plataforma que las configure.'
