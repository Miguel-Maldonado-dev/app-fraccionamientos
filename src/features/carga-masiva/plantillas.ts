import ExcelJS from 'exceljs'
import { ENCABEZADOS, type TipoCarga } from './tipos'

const EJEMPLOS: Record<TipoCarga, string[]> = {
  domicilios: ['CALLE ROBLE 123', 'Juan Pérez', '6141234567', '', '2026-01-15', ''],
  tarjetas: ['CALLE ROBLE 123', '1234567890', 'Auto'],
  controles: ['CALLE ROBLE 123', '12345678', '12345679', '', '', 'Control principal'],
}

/** Libro `.xlsx` con los encabezados del tipo y una fila de ejemplo (todo como texto). */
export async function plantilla(tipo: TipoCarga): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  const hoja = wb.addWorksheet(tipo)
  const encabezados = ENCABEZADOS[tipo]
  hoja.columns = encabezados.map((h) => ({ header: h, key: h, width: 22, style: { numFmt: '@' } }))
  hoja.getRow(1).font = { bold: true }
  hoja.addRow(EJEMPLOS[tipo])
  const buf = await wb.xlsx.writeBuffer()
  const bytes = new Uint8Array(buf as ArrayBuffer)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}
