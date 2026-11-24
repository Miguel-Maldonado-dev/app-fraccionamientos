import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { credencialesExcel, credencialesPdf } from './credenciales'
import { AVISO_CREDENCIALES } from './datos'

const CREDS = [
  { direccion: 'ROBLE 1', residente: 'Ana', usuario: '6141234567', password: 'abcDEF2345' },
  { direccion: 'ROBLE 2', residente: 'Ana', usuario: '6141234567', password: null, nota: 'Misma cuenta que ROBLE 1' },
]

describe('export/credenciales', () => {
  it('Excel con encabezados, contraseñas, notas y aviso', async () => {
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(await (await credencialesExcel(CREDS)).arrayBuffer())
    const ws = wb.worksheets[0]
    const filas = ws.getSheetValues().slice(1).map((r) => (Array.isArray(r) ? r.slice(1) : []))
    expect(filas[0]).toEqual(['Domicilio', 'Residente', 'Usuario', 'Contraseña temporal'])
    expect(filas[1]).toEqual(['ROBLE 1', 'Ana', '6141234567', 'abcDEF2345'])
    expect(filas[2]).toEqual(['ROBLE 2', 'Ana', '6141234567', 'Misma cuenta que ROBLE 1'])
    expect(filas.flat()).toContain(AVISO_CREDENCIALES)
  })

  it('PDF con encabezado, aviso y número de páginas', async () => {
    const muchas = Array.from({ length: 80 }, (_, i) => ({ ...CREDS[0], direccion: `CALLE ${i}` }))
    const blob = credencialesPdf(muchas, { fraccionamiento: 'Lago Amadeo', fecha: '2026-11-20' }, null)
    expect(blob.type).toBe('application/pdf')
    const texto = new TextDecoder('latin1').decode(await blob.arrayBuffer())
    expect(texto).toContain('Lago Amadeo')
    expect(texto).toMatch(/P.gina 1 de 3/)
    expect(texto).toMatch(/P.gina 3 de 3/)
    expect(texto).toContain('abcDEF2345')
  })
})
