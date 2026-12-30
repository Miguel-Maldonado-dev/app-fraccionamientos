import { matches } from '@/lib/search'
import { percentOf } from '@/lib/percent'
import type { DomicilioInfo } from '../queries'

/** Valor del filtro de tipo de cuota para domicilios sin tipo asignado. */
export const SIN_TIPO_CUOTA = '__sin_tipo__'

/** Vista de la pantalla de domicilios: los domicilios (por omisión) o las cuentas de servicio. */
export type VistaDomicilios = 'domicilios' | 'servicio'

/** Lee la vista de un parámetro de URL; cualquier otro valor es la vista de domicilios. */
export const vistaDe = (v: string | null | undefined): VistaDomicilios => (v === 'servicio' ? 'servicio' : 'domicilios')

/**
 * Opciones del filtro de tipo de cuota a partir de los domicilios (orden alfabético; "Sin asignar" al final).
 * Las cuentas de servicio no tienen tipo de cuota y viven en su propia vista.
 */
export function opcionesTipoCuota(rows: DomicilioInfo[]): { value: string; label: string }[] {
  const nombres = [...new Set(rows.map((r) => r.tipo_cuota).filter((t): t is string => !!t))].sort((a, b) =>
    a.localeCompare(b, 'es'),
  )
  const opciones = nombres.map((n) => ({ value: n, label: n }))
  if (rows.some((r) => !r.tipo_cuota && !r.es_servicio)) opciones.push({ value: SIN_TIPO_CUOTA, label: 'Sin asignar' })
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
  f: {
    query: string
    estatus: string | null
    tipoCuota?: string | null
    acceso?: string | null
    vista?: VistaDomicilios
  },
): DomicilioInfo[] {
  const servicio = f.vista === 'servicio'
  return rows.filter(
    (r) =>
      Boolean(r.es_servicio) === servicio &&
      matches([r.direccion, r.residente_principal], f.query) &&
      (f.acceso == null || (f.acceso === 'manual' ? r.acceso_manual === true : r.acceso === f.acceso)) &&
      // Estatus y tipo de cuota no aplican a las cuentas de servicio.
      (servicio ||
        ((f.estatus === null || r.estatus === f.estatus) &&
          (f.tipoCuota == null ||
            (f.tipoCuota === SIN_TIPO_CUOTA ? !r.tipo_cuota : r.tipo_cuota === f.tipoCuota)))),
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
