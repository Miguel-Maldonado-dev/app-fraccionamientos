import { TIPO_MOVIMIENTO } from '@/lib/constants'
import type { Views } from '@/lib/supabase/types'

type Mov = Views<'movimientos_info'>

export function movimientosMetrics(rows: Mov[]): { ingresos: number; egresos: number; total: number } {
  let ingresos = 0
  let egresos = 0
  for (const r of rows) {
    if (r.tipo_id === TIPO_MOVIMIENTO.INGRESO) ingresos += r.importe ?? 0
    else if (r.tipo_id === TIPO_MOVIMIENTO.EGRESO) egresos += r.importe ?? 0
  }
  return { ingresos, egresos, total: rows.length }
}
