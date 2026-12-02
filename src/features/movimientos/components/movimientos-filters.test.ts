import { describe, expect, it } from 'vitest'
import type { Views } from '@/lib/supabase/types'
import { movimientosMetrics } from './movimientos-filters'

type Mov = Views<'movimientos_info'>
const m = (over: Partial<Mov>): Mov =>
  ({ id: 1, tipo_id: 1, descripcion: 'Cuota', referencia: 'r1', importe: 100, fecha_movimiento: '2026-09-10', ...over }) as Mov

const rows = [
  m({ id: 1 }),
  m({ id: 2, tipo_id: 2, importe: 30, fecha_movimiento: '2025-02-01', descripcion: 'Jardinería' }),
]

describe('movimientos-filters', () => {
  it('metrics', () => {
    expect(movimientosMetrics(rows)).toEqual({ ingresos: 100, egresos: 30, total: 2 })
  })
})
