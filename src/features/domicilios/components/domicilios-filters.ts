import { matches } from '@/lib/search'
import { percentOf } from '@/lib/percent'
import type { DomicilioInfo } from '../queries'

/** Valor del filtro de tipo de cuota para domicilios sin tipo asignado. */
export const SIN_TIPO_CUOTA = '__sin_tipo__'

/** Valor del filtro de tipo de cuota que deja solo las cuentas de servicio. */
export const CUENTAS_SERVICIO = '__servicio__'

/**
 * Opciones del filtro de tipo de cuota a partir de los domicilios (orden alfabético; "Sin asignar" y, si hay
 * alguna, "Cuentas de servicio" al final).
 */
export function opcionesTipoCuota(rows: DomicilioInfo[]): { value: string; label: string }[] {
  const nombres = [...new Set(rows.map((r) => r.tipo_cuota).filter((t): t is string => !!t))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  )
  const opciones = nombres.map((n) => ({ value: n, label: n }))
  if (rows.some((r) => !r.tipo_cuota && !r.es_servicio)) opciones.push({ value: SIN_TIPO_CUOTA, label: 'Sin asignar' })
  if (rows.some((r) => r.es_servicio)) opciones.push({ value: CUENTAS_SERVICIO, label: 'Cuentas de servicio' })
  return opciones
}

/** Opciones del filtro de acceso; `manual` = con ajuste manual de un administrador. */
export const ACCESO_OPTIONS = [
  { value: 'Activo', label: 'Activo' },
  { value: 'Inactivo', label: 'Inactivo' },
  { value: 'Sin sincronizar', label: 'Sin sincronizar' },
  { value: 'manual', label: 'Ajuste manual' },
]

export function filterDomicilios(
  rows: DomicilioInfo[],
  f: { query: string; estatus: string | null; tipoCuota?: string | null; acceso?: string | null },
): DomicilioInfo[] {
  return rows.filter(
    (r) =>
      matches([r.direccion, r.residente_principal], f.query) &&
      (f.estatus === null || r.estatus === f.estatus) &&
      (f.acceso == null || (f.acceso === 'manual' ? r.acceso_manual === true : r.acceso === f.acceso)) &&
      (f.tipoCuota == null ||
        (f.tipoCuota === CUENTAS_SERVICIO
          ? r.es_servicio === true
          : f.tipoCuota === SIN_TIPO_CUOTA
            ? !r.tipo_cuota && !r.es_servicio
            : r.tipo_cuota === f.tipoCuota)),
  )
}

/** Las cuentas de servicio no son unidades: no entran en el total ni en los porcentajes. */
export function domiciliosMetrics(todas: DomicilioInfo[]) {
  const rows = todas.filter((r) => !r.es_servicio)
  const total = rows.length
  const alCorriente = rows.filter((r) => r.estatus === 'Al corriente').length
  const morosos = rows.filter((r) => r.estatus === 'Moroso').length
  return {
    total,
    alCorriente,
    morosos,
    pctAlCorriente: percentOf(alCorriente, total),
    pctMorosos: percentOf(morosos, total),
  }
}
