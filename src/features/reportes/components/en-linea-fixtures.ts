import type { Views } from '@/lib/supabase/types'

type Row = Views<'reporte_pagos_en_linea'>

export function filaEnLinea(over: Partial<Row>): Row {
  return {
    clave: 'p1',
    intento_id: 1,
    pago_id: 1,
    fraccionamiento_id: 1,
    estado: 'pagado',
    fecha_pago: '2026-01-10',
    domicilio_id: 1,
    direccion: 'Calle 1',
    residente: 'Ana',
    concepto: 'Mantenimiento',
    periodo: 'Ene/2026',
    importe: 500,
    comision: null,
    comision_a_cargo: 'fraccionamiento',
    payment_intent_id: 'pi_1',
    detalle: null,
    comision_absorbida: null,
    ...over,
  }
}

/** Intento de 3 cuotas (comisión en la primera) y un intento por revisar de un residente eliminado. */
export const FILAS_EN_LINEA: Row[] = [
  filaEnLinea({ clave: 'p1', pago_id: 1, comision: 66.12, comision_absorbida: 66.12 }),
  filaEnLinea({ clave: 'p2', pago_id: 2, periodo: 'Feb/2026' }),
  filaEnLinea({ clave: 'p3', pago_id: 3, periodo: 'Mar/2026' }),
  filaEnLinea({
    clave: 'i2', intento_id: 2, pago_id: null, estado: 'revisar', residente: 'Residente eliminado',
    concepto: null, periodo: null, importe: 300, comision: 14, comision_a_cargo: 'residente',
    payment_intent_id: 'pi_2', detalle: 'Cuota ya pagada',
  }),
]
