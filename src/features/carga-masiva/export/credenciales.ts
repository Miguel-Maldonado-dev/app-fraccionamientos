import ExcelJS from 'exceljs'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatDate } from '@/lib/dates'
import type { Credencial } from '../ejecucion'
import { AVISO_CREDENCIALES, ENCABEZADOS_CREDENCIALES, filasCredenciales } from './datos'

/*
 * Este módulo trae exceljs y jsPDF: se importa con `import()` solo al descargar,
 * para que esas librerías no formen parte de la carga de la pantalla.
 */

type Rgb = [number, number, number]
const PDF_NAVY: Rgb = [7, 31, 73] // #071F49
const PDF_PRIMARIO: Rgb = [8, 107, 184] // #086BB8
const PDF_TEXTO_SECUNDARIO: Rgb = [73, 105, 133] // #496985
const PELIGRO: Rgb = [180, 47, 47] // #B42F2F

export type MetaCredenciales = { fraccionamiento: string; fecha: string }

/** Libro de una hoja con encabezados en negritas y todas las celdas como texto. */
export async function libroExcel(
  hoja: string,
  encabezados: readonly string[],
  filas: readonly (readonly string[])[],
  nota?: string,
): Promise<Blob> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet(hoja, { views: [{ state: 'frozen', ySplit: 1 }] })
  ws.columns = encabezados.map((h) => ({ header: h, key: h, width: 26, style: { numFmt: '@' } }))
  ws.getRow(1).font = { bold: true }
  for (const f of filas) ws.addRow([...f])
  if (nota) {
    ws.addRow([])
    ws.addRow([nota]).font = { italic: true }
  }
  const buf = (await wb.xlsx.writeBuffer()) as ArrayBuffer
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

export function credencialesExcel(creds: readonly Credencial[]): Promise<Blob> {
  return libroExcel('Credenciales', ENCABEZADOS_CREDENCIALES, filasCredenciales(creds), AVISO_CREDENCIALES)
}

/** `logo`: data URL PNG (ver `cargarLogo`); sin logo el encabezado empieza arriba. */
export function credencialesPdf(creds: readonly Credencial[], meta: MetaCredenciales, logo?: string | null): Blob {
  const doc = new jsPDF({ unit: 'pt', format: 'letter' })
  const margen = 40
  let y = 50
  if (logo) {
    try {
      doc.addImage(logo, 'PNG', margen, 22, 116, 24)
      y += 34
    } catch {
      // Logo ilegible: el PDF sale sin él.
    }
  }
  const ancho = doc.internal.pageSize.getWidth()
  doc.setFont('helvetica', 'bold').setFontSize(16).setTextColor(...PDF_NAVY)
  doc.text(`Credenciales de la app · ${meta.fraccionamiento}`, margen, y)
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(...PDF_TEXTO_SECUNDARIO)
  doc.text(`Generado el ${formatDate(meta.fecha)}`, margen, y + 18)
  doc.setFont('helvetica', 'bold').setTextColor(...PELIGRO)
  const aviso = doc.splitTextToSize(AVISO_CREDENCIALES, ancho - margen * 2) as string[]
  doc.text(aviso, margen, y + 36)

  autoTable(doc, {
    startY: y + 36 + aviso.length * 12 + 8,
    margin: { left: margen, right: margen, bottom: 40 },
    head: [[...ENCABEZADOS_CREDENCIALES]],
    body: filasCredenciales(creds),
    styles: { fontSize: 9, cellPadding: 5, valign: 'middle' },
    headStyles: { fillColor: PDF_PRIMARIO, textColor: 255, fontStyle: 'bold' },
    columnStyles: { 3: { font: 'courier', fontStyle: 'bold' } },
    didParseCell: (data) => {
      // Las notas (sin contraseña) van en texto normal.
      if (data.section === 'body' && data.column.index === 3 && creds[data.row.index]?.password == null) {
        data.cell.styles.font = 'helvetica'
        data.cell.styles.fontStyle = 'italic'
      }
    },
  })

  const total = doc.getNumberOfPages()
  const alto = doc.internal.pageSize.getHeight()
  for (let p = 1; p <= total; p++) {
    doc.setPage(p)
    doc.setFont('helvetica', 'normal').setFontSize(8).setTextColor(...PDF_TEXTO_SECUNDARIO)
    doc.text(`Página ${p} de ${total}`, ancho - margen, alto - 20, { align: 'right' })
  }
  return new Blob([doc.output('arraybuffer')], { type: 'application/pdf' })
}
