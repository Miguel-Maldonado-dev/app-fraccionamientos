import type { LimitesDomicilio } from '@/features/fraccionamientos/limites'

export type TipoCarga = 'domicilios' | 'tarjetas' | 'controles'

export const TIPOS_CARGA: readonly TipoCarga[] = ['domicilios', 'tarjetas', 'controles']

/** Encabezados canónicos de cada archivo, en el orden de la plantilla y la exportación. */
export const ENCABEZADOS: Record<TipoCarga, readonly string[]> = {
  domicilios: ['direccion', 'residente', 'telefono', 'tipo_cuota', 'fecha_alta', 'observaciones'],
  tarjetas: ['direccion', 'tarjeta', 'descripcion'],
  controles: ['direccion', 'boton1', 'boton2', 'boton3', 'boton4', 'descripcion'],
}

/** Columnas que deben venir en el archivo (los valores se validan por fila). */
export const ENCABEZADOS_OBLIGATORIOS: Record<TipoCarga, readonly string[]> = {
  domicilios: ['direccion'],
  tarjetas: ['direccion', 'tarjeta'],
  controles: ['direccion'],
}

export const MAX_BYTES_ARCHIVO = 5 * 1024 * 1024
export const MAX_FILAS = 5000

/** Datos existentes del fraccionamiento contra los que se valida (llaves normalizadas). */
export type Snapshot = {
  /** dirección normalizada → id del domicilio */
  direcciones: Map<string, number>
  /** nombre normalizado (`normalizarClave`) → id del tipo de cuota */
  tiposCuota: Map<string, number>
  /** números de tarjeta en decimal sin ceros a la izquierda */
  tarjetas: Set<string>
  /** id del domicilio → por control, sus códigos RF ordenados y unidos por `,` */
  controles: Map<number, string[]>
  /** teléfonos (10 dígitos) que ya tienen cuenta de la app */
  telefonosConCuenta: Set<string>
  /** id del domicilio → número de tarjetas que ya tiene */
  tarjetasPorDomicilio: Map<number, number>
  /** topes por domicilio del fraccionamiento */
  limites: LimitesDomicilio
  /** domicilios que ocupan lugar del tope (sin cuentas de servicio); ausente ⇒ `direcciones.size` */
  domiciliosOcupados?: number
  /** tope de domicilios del fraccionamiento; ausente ⇒ sin tope en la validación (la base lo exige igual) */
  maxDomicilios?: number
}

export type DatosDomicilio = {
  direccion: string
  residente: string | null
  telefono: string | null
  tipoCuotaId: number | null
  fechaAlta: string
  observaciones: string | null
}

export type DatosTarjeta = { direccion: string; domicilioId: number | null; numero: string; descripcion: string | null }

export type BotonCarga = { boton: 0 | 1 | 2 | 3; rf_code: number }

export type DatosControl = {
  direccion: string
  domicilioId: number | null
  botones: BotonCarga[]
  descripcion: string | null
}

export type EstadoFila = 'crear' | 'omitir' | 'error'

export type FilaPrevia = {
  /** número de renglón en el archivo (el encabezado es el 1) */
  fila: number
  estado: EstadoFila
  motivo?: string
  advertencias: string[]
  datos: DatosDomicilio | DatosTarjeta | DatosControl
}

export type ResultadoLectura = { ok: true; filas: Record<string, string>[] } | { ok: false; error: string }

/** Minúsculas, sin acentos y sin espacios sobrantes (para encabezados y nombres de catálogo). */
export function normalizarClave(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
}

/** Igual que `domicilioSchema`: trim + mayúsculas. */
export function normalizarDireccion(s: string): string {
  return s.trim().toUpperCase()
}

/** Llave de un control para detectar duplicados: códigos RF ordenados y unidos por `,`. */
export function claveControl(rfCodes: number[]): string {
  return [...rfCodes].sort((a, b) => a - b).join(',')
}
