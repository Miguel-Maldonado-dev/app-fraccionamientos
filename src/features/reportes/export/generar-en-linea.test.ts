// @vitest-environment node
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { FILAS_EN_LINEA } from '../components/en-linea-fixtures'
import { totalesEnLinea } from '../totals'
import { filasExportEnLinea } from './filas-en-linea'
import { crearExcelPagosEnLinea, crearPdfPagosEnLinea, ENCABEZADOS_EN_LINEA, type MetaEnLinea } from './generar'

const filas = filasExportEnLinea(FILAS_EN_LINEA)
const meta: MetaEnLinea = {
  fraccionamiento: 'Fracc Demo',
  inicio: '2026-01-01',
  fin: '2026-01-31',
  generado: '2026-01-31',
  ...totalesEnLinea(FILAS_EN_LINEA),
}

describe('filasExportEnLinea', () => {
  it('estado, concepto y comisión una vez', () => {
    expect(filas.map((f) => f.estado)).toEqual(['Registrado', 'Registrado', 'Registrado', 'Por revisar'])
    expect(filas.map((f) => f.comision)).toEqual([66.12, null, null, 14])
    expect(filas[0].concepto).toBe('Mantenimiento · Ene/2026')
    expect(filas[3]).toMatchObject({ concepto: 'Cuota ya pagada', residente: 'Residente eliminado', comisionResidente: true })
  })
})

describe('crearExcelPagosEnLinea', () => {
  it('hoja con columnas del reporte y hoja Información con totales', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await crearExcelPagosEnLinea(filas, meta))
    const ws = wb.getWorksheet('Pagos en línea')!
    const enc = (ws.getRow(1).values as unknown[]).slice(1)
    for (const h of ENCABEZADOS_EN_LINEA) expect(enc).toContain(h)
    expect(ws.getRow(2).getCell(5).value).toBe(500)
    expect(ws.getRow(2).getCell(6).value).toBe(66.12)
    expect(ws.getRow(3).getCell(6).value).toBeNull()
    expect(ws.getRow(5).getCell(7).value).toBe('a cargo del residente')
    expect(ws.getRow(5).getCell(9).value).toBe('Por revisar')
    const info = wb.getWorksheet('Información')!
    expect(info.getRow(4).getCell(2).value).toBe('$1,500.00')
  })
})

describe('crearPdfPagosEnLinea', () => {
  it('genera un PDF', () => {
    const pdf = new TextDecoder('latin1').decode(crearPdfPagosEnLinea(filas, meta))
    expect(pdf.startsWith('%PDF')).toBe(true)
    expect(pdf).toContain('Pagos en l')
  })
})
