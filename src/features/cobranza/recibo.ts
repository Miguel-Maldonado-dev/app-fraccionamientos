import { formatDate } from '@/lib/dates'
import { nombreMes } from '@/lib/months'
import type { Ticket } from '@/features/pagos/recibo/pdf'

export type ReciboPlataforma = {
  fraccionamiento: string
  anio: number
  mes: number
  fechaVencimiento: string
  fechaPago: string
  metodo: string
  referencia: string | null
  folio: string
  importe: number
}

/** Ticket del recibo que la plataforma emite al fraccionamiento por su mensualidad. */
export function ticketPlataforma(r: ReciboPlataforma): Ticket {
  const campos: [string, string][] = [
    ['Fraccionamiento:', r.fraccionamiento],
    ['Periodo:', `${nombreMes(r.mes)} ${r.anio}`],
    ['Concepto:', 'Póliza de soporte y uso de la plataforma'],
    ['Vencimiento:', formatDate(r.fechaVencimiento)],
    ['Fecha de pago:', formatDate(r.fechaPago)],
    ['Método:', r.metodo],
  ]
  if (r.referencia) campos.push(['Referencia:', r.referencia])
  return {
    encabezado: null,
    titulo: 'RECIBO DE PAGO',
    subtitulo: 'Póliza de soporte y uso de la plataforma',
    campos,
    importes: [{ etiqueta: 'Mensualidad', valor: r.importe }],
    total: r.importe,
    etiquetaCodigo: 'Folio',
  }
}

export type ReciboExtraPlataforma = {
  fraccionamiento: string
  concepto: string
  fechaPago: string
  metodo: string
  referencia: string | null
  folio: string
  importe: number
}

/** Ticket de un pago extra (implementación, instalaciones, etc.): el concepto es la partida. */
export function ticketExtraPlataforma(r: ReciboExtraPlataforma): Ticket {
  const campos: [string, string][] = [
    ['Fraccionamiento:', r.fraccionamiento],
    ['Concepto:', r.concepto],
    ['Fecha de pago:', formatDate(r.fechaPago)],
    ['Método:', r.metodo],
  ]
  if (r.referencia) campos.push(['Referencia:', r.referencia])
  return {
    encabezado: null,
    titulo: 'RECIBO DE PAGO',
    subtitulo: r.concepto,
    campos,
    importes: [{ etiqueta: r.concepto, valor: r.importe }],
    total: r.importe,
    etiquetaCodigo: 'Folio',
  }
}
