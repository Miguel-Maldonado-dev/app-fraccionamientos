import type { Views } from '@/lib/supabase/types'

export type FilaEnLinea = {
  fecha: string
  domicilio: string
  residente: string
  concepto: string
  importe: number
  /** Nulo en las cuotas que no llevan la comisión (va una vez por intento). */
  comision: number | null
  comisionResidente: boolean
  referencia: string
  estado: string
}

/** Filas del reporte "Pagos en línea" para la exportación (sin dependencias pesadas). */
export function filasExportEnLinea(rows: Views<'reporte_pagos_en_linea'>[]): FilaEnLinea[] {
  return rows.map((r) => ({
    fecha: r.fecha_pago ?? '',
    domicilio: r.direccion ?? '—',
    residente: r.residente ?? '—',
    concepto:
      r.estado === 'revisar'
        ? (r.detalle ?? '—')
        : [r.concepto, r.periodo].filter(Boolean).join(' · ') || '—',
    importe: r.importe ?? 0,
    comision: r.comision,
    comisionResidente: r.comision_a_cargo === 'residente',
    referencia: r.payment_intent_id ?? '—',
    estado: r.estado === 'revisar' ? 'Por revisar' : 'Registrado',
  }))
}
