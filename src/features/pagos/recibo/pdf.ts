import { jsPDF } from 'jspdf'
import QRCode from 'qrcode'
import { formatMoney } from '@/lib/format'
import type { ReciboDatos } from './datos'

const ANCHO = 164 // 58 mm
const MARGEN = 8
const UTIL = ANCHO - MARGEN * 2 // 148
const LOGO_ALTO = Math.round((UTIL * 217) / 1047) // ~31
const QR = 72
const INTERLINEA = 1.2

type Doc = jsPDF

/** Una etiqueta en negrita seguida del valor, ajustado a varias líneas. */
function campo(doc: Doc, y: number, etiqueta: string, valor: string, dibujar: boolean): number {
  doc.setFontSize(8)
  doc.setFont('helvetica', 'bold')
  const ancho = doc.getTextWidth(`${etiqueta} `)
  doc.setFont('helvetica', 'normal')
  const lineas = doc.splitTextToSize(valor, UTIL - ancho) as string[]
  if (dibujar) {
    doc.setFont('helvetica', 'bold')
    doc.text(etiqueta, MARGEN, y)
    doc.setFont('helvetica', 'normal')
    doc.text(lineas[0] ?? '', MARGEN + ancho, y)
    // Las líneas siguientes usan todo el ancho útil.
    const resto = doc.splitTextToSize(lineas.slice(1).join(' '), UTIL) as string[]
    resto.forEach((l, i) => doc.text(l, MARGEN, y + (i + 1) * 8 * INTERLINEA))
  }
  const resto = lineas.length > 1 ? (doc.splitTextToSize(lineas.slice(1).join(' '), UTIL) as string[]).length : 0
  return y + (1 + resto) * 8 * INTERLINEA + 2
}

function linea(doc: Doc, y: number, dibujar: boolean): number {
  if (dibujar) {
    doc.setLineWidth(0.5)
    doc.line(MARGEN, y, ANCHO - MARGEN, y)
  }
  return y + 7
}

// Helvetica estándar no trae U+2212 (jsPDF pasa a modo Unicode y rompe los acentos): se usa el guion ASCII.
function importe(doc: Doc, y: number, etiqueta: string, valor: number, dibujar: boolean, negrita = false): number {
  const tam = negrita ? 10 : 8
  if (dibujar) {
    doc.setFontSize(tam)
    doc.setFont('helvetica', negrita ? 'bold' : 'normal')
    doc.text(etiqueta, MARGEN, y)
    doc.text(formatMoney(valor), ANCHO - MARGEN, y, { align: 'right' })
  }
  return y + tam * INTERLINEA + 1
}

/** Contenido genérico del ticket: lo comparten el recibo de domicilios y el de la plataforma. */
export type Ticket = {
  /** Nombre en negritas sobre el título (p. ej. el fraccionamiento); se omite si es nulo. */
  encabezado: string | null
  titulo: string
  subtitulo?: string
  campos: [string, string][]
  importes: { etiqueta: string; valor: number }[]
  total: number
  /** Etiqueta del código bajo el QR. */
  etiquetaCodigo: string
}

function ticketDeRecibo(datos: ReciboDatos): Ticket {
  const campos: [string, string][] = [
    ['Dirección:', datos.direccion],
    ['Residente:', datos.residente],
  ]
  if (datos.periodo) campos.push(['Periodo:', datos.periodo])
  campos.push(['Concepto:', datos.concepto])
  if (datos.fechaVencimiento) campos.push(['Vencimiento:', datos.fechaVencimiento])
  campos.push(['Fecha de pago:', datos.fechaPago])
  const importes = [{ etiqueta: 'Subtotal', valor: datos.subtotal }]
  if (datos.recargo) importes.push({ etiqueta: '+ Recargo', valor: datos.recargo })
  if (datos.descuento) importes.push({ etiqueta: '- Descuento', valor: datos.descuento })
  return {
    encabezado: datos.fraccionamiento,
    titulo: 'RECIBO DE PAGO',
    campos,
    importes,
    total: datos.total,
    etiquetaCodigo: 'Referencia',
  }
}

/** Recorre el ticket; con `dibujar` falso solo mide. Devuelve la posición final (alto de la página). */
function recorrer(
  doc: Doc,
  ticket: Ticket,
  conLogo: boolean,
  dibujar: boolean,
  referencia = '',
): { alto: number; qrY: number } {
  doc.setTextColor(0, 0, 0)
  doc.setDrawColor(0, 0, 0)
  let y = MARGEN
  if (conLogo) y += LOGO_ALTO + 6

  doc.setFontSize(10)
  doc.setFont('helvetica', 'bold')
  if (ticket.encabezado) {
    const nombre = doc.splitTextToSize(ticket.encabezado, UTIL) as string[]
    if (dibujar) nombre.forEach((l, i) => doc.text(l, ANCHO / 2, y + 8 + i * 12, { align: 'center' }))
    y += nombre.length * 12 + 2
  }
  if (dibujar) doc.text(ticket.titulo, ANCHO / 2, y + 8, { align: 'center' })
  y += 14
  if (ticket.subtitulo) {
    doc.setFontSize(8)
    doc.setFont('helvetica', 'normal')
    const sub = doc.splitTextToSize(ticket.subtitulo, UTIL) as string[]
    if (dibujar) sub.forEach((l, i) => doc.text(l, ANCHO / 2, y + 4 + i * 10, { align: 'center' }))
    y += sub.length * 10 + 2
  }

  y = linea(doc, y, dibujar)
  y += 6
  for (const [etiqueta, valor] of ticket.campos) y = campo(doc, y, etiqueta, valor, dibujar)

  y = linea(doc, y, dibujar)
  y += 6
  for (const i of ticket.importes) y = importe(doc, y, i.etiqueta, i.valor, dibujar)
  y += 3
  y = importe(doc, y, 'TOTAL', ticket.total, dibujar, true)

  y = linea(doc, y, dibujar)
  y += 4
  const qrY = y
  y += QR + 6

  doc.setFontSize(7)
  doc.setFont('helvetica', 'normal')
  const ref = doc.splitTextToSize(`${ticket.etiquetaCodigo}: ${referencia || '0'.repeat(36)}`, UTIL) as string[]
  if (dibujar) ref.forEach((l, i) => doc.text(l, ANCHO / 2, y + 6 + i * 8, { align: 'center' }))
  y += ref.length * 8 + 4
  if (dibujar) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.text('Gracias por su pago', ANCHO / 2, y + 7, { align: 'center' })
    doc.setFontSize(7)
    doc.setFont('helvetica', 'normal')
    doc.text('WEADMI · Gestión residencial', ANCHO / 2, y + 17, { align: 'center' })
  }
  return { alto: y + 17 + MARGEN, qrY }
}

/** Alto en pt del ticket, medido sin dibujar. */
export function medirRecibo(datos: ReciboDatos, conLogo: boolean): number {
  return medirTicket(ticketDeRecibo(datos), conLogo)
}

export function medirTicket(ticket: Ticket, conLogo: boolean): number {
  const doc = new jsPDF({ unit: 'pt', format: [ANCHO, 2000] })
  return Math.ceil(recorrer(doc, ticket, conLogo, false).alto)
}

export async function generarReciboPdf(
  datos: ReciboDatos,
  referencia: string,
  logo?: string | null,
  opciones?: { comprimir?: boolean },
): Promise<Uint8Array> {
  return generarTicketPdf(ticketDeRecibo(datos), referencia, logo, opciones)
}

/** Ticket de 58 mm con logo, campos, importes y QR de `referencia`. */
export async function generarTicketPdf(
  ticket: Ticket,
  referencia: string,
  logo?: string | null,
  opciones?: { comprimir?: boolean },
): Promise<Uint8Array> {
  const conLogo = Boolean(logo)
  const alto = medirTicket(ticket, conLogo)
  const doc = new jsPDF({ unit: 'pt', format: [ANCHO, alto], compress: opciones?.comprimir ?? true })
  // Dibuja con el mismo recorrido que la medición.
  const { qrY } = recorrer(doc, ticket, conLogo, true, referencia)

  if (logo) doc.addImage(logo, 'PNG', MARGEN, MARGEN, UTIL, LOGO_ALTO, undefined, 'FAST')

  const qr = await QRCode.toDataURL(referencia, {
    margin: 0,
    color: { dark: '#000000', light: '#FFFFFF' },
  })
  doc.addImage(qr, 'PNG', (ANCHO - QR) / 2, qrY, QR, QR, undefined, 'FAST')

  return new Uint8Array(doc.output('arraybuffer'))
}
