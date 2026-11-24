/* Constantes y tipos de la ejecución de la carga masiva (`./actions` es `'use server'` y solo exporta acciones). */

export const TAMANO_BLOQUE = 50

export const MSG_TIPO_INVALIDO = 'Tipo de carga no válido.'
export const MSG_SIN_ARCHIVO = 'Selecciona un archivo.'
export const MSG_FRACCIONAMIENTO_NO_ENCONTRADO = 'Fraccionamiento no encontrado.'
export const MSG_BLOQUE_INVALIDO = `Cada bloque debe tener de 1 a ${TAMANO_BLOQUE} filas.`
export const MSG_NOTA_CUENTA_EXISTENTE = 'Cuenta existente, usa su contraseña actual'
export const MSG_CUENTA_SIN_CREDENCIAL =
  'Cuenta creada sin credencial: restablecer contraseña desde el detalle del domicilio'
export const MSG_ERROR_FILA = 'Error inesperado al guardar la fila'
export const PREFIJO_MISMA_CUENTA = 'Misma cuenta que '

export type Credencial = {
  direccion: string
  residente: string
  usuario: string
  password: string | null
  nota?: string
}

export type ResultadoFila = {
  fila: number
  estado: 'creado' | 'omitido' | 'error'
  motivo?: string
  advertencias: string[]
  credencial?: Credencial
}

export type ResumenPrevia = { crear: number; omitir: number; error: number }
