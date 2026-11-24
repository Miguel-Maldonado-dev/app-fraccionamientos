import type { Credencial } from '../ejecucion'
import type { DatosControl, DatosDomicilio, DatosTarjeta, FilaPrevia, TipoCarga } from '../tipos'

/* Piezas puras de los archivos de la carga masiva (sin exceljs ni jsPDF; ver `./credenciales`). */

export const AVISO_CREDENCIALES =
  'Contraseñas temporales: el residente debe cambiarla al iniciar sesión en la app. Este documento es confidencial.'
export const ENCABEZADOS_CREDENCIALES = ['Domicilio', 'Residente', 'Usuario', 'Contraseña temporal'] as const

export function slug(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'fraccionamiento'
  )
}

/** `carga-<tipo>-<fraccionamiento>-<fecha>.<ext>` */
export function nombreArchivo(prefijo: string, fraccionamiento: string, fecha: string, ext: string): string {
  return `${prefijo}-${slug(fraccionamiento)}-${fecha}.${ext}`
}

function celdaCsv(v: string): string {
  return /[",\r\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

/** CSV con BOM (Excel lo abre como UTF-8), separado por comas. */
export function csv(encabezados: readonly string[], filas: readonly (readonly string[])[]): string {
  return '﻿' + [encabezados, ...filas].map((f) => f.map(celdaCsv).join(',')).join('\r\n') + '\r\n'
}

/** Texto corto con los datos clave de la fila para la vista previa y el CSV de errores. */
export function datosClave(tipo: TipoCarga, f: FilaPrevia): string {
  if (tipo === 'domicilios') {
    const d = f.datos as DatosDomicilio
    return [d.direccion, d.residente, d.telefono].filter(Boolean).join(' · ')
  }
  if (tipo === 'tarjetas') {
    const d = f.datos as DatosTarjeta
    return [d.direccion, d.numero ? `Tarjeta ${d.numero}` : ''].filter(Boolean).join(' · ')
  }
  const d = f.datos as DatosControl
  const botones = d.botones.map((b) => `B${b.boton + 1}: ${b.rf_code}`).join(', ')
  return [d.direccion, botones].filter(Boolean).join(' · ')
}

/** CSV con las filas con error (y advertencias) de la vista previa. */
export function csvErrores(tipo: TipoCarga, filas: readonly FilaPrevia[]): string {
  return csv(
    ['fila', 'motivo', 'advertencias', 'datos'],
    filas
      .filter((f) => f.estado === 'error')
      .map((f) => [String(f.fila), f.motivo ?? '', f.advertencias.join('; '), datosClave(tipo, f)]),
  )
}

/** Renglones de credenciales: sin contraseña, la columna lleva la nota (cuenta existente, misma cuenta…). */
export function filasCredenciales(creds: readonly Credencial[]): string[][] {
  return creds.map((c) => [c.direccion, c.residente, c.usuario, c.password ?? c.nota ?? ''])
}
