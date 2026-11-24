import ExcelJS from 'exceljs'
import { describe, expect, test } from 'vitest'
import { leerArchivo, parsearCsv } from './archivo'
import { plantilla } from './plantillas'

const csv = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer

async function xlsx(filas: unknown[][]): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook()
  const hoja = wb.addWorksheet('Hoja1')
  for (const f of filas) hoja.addRow(f)
  wb.addWorksheet('Otra').addRow(['ignorada'])
  const buf = await wb.xlsx.writeBuffer()
  const bytes = new Uint8Array(buf as ArrayBuffer)
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
}

describe('parsearCsv', () => {
  test('comillas con comas, comillas escapadas y saltos de línea', () => {
    expect(parsearCsv('a,b\r\n"x, y","di ""hola""\notra"\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'di "hola"\notra'],
    ])
  })
})

describe('parsearCsv comillas', () => {
  test('comillas a mitad del campo son literales', () => {
    expect(parsearCsv('a,b\nCalle 5" norte,x\n')).toEqual([
      ['a', 'b'],
      ['Calle 5" norte', 'x'],
    ])
  })

  test('comillas sin cerrar ⇒ null y error de archivo', async () => {
    expect(parsearCsv('a\n"abc\n')).toBeNull()
    expect(await leerArchivo('x.csv', csv('direccion\n"Roble 1\n'), 'domicilios')).toEqual({
      ok: false,
      error: 'CSV inválido: comillas sin cerrar',
    })
  })
})

describe('leerArchivo CSV', () => {
  test('BOM, separador ; y celdas entre comillas', async () => {
    const texto = '\uFEFFDirección;Residente;Teléfono\n"Roble 1; A";"Pérez, Juan";614 123 4567\n'
    const r = await leerArchivo('d.csv', csv(texto), 'domicilios')
    expect(r).toEqual({
      ok: true,
      filas: [
        {
          __fila: '2',
          direccion: 'Roble 1; A',
          residente: 'Pérez, Juan',
          telefono: '614 123 4567',
          tipo_cuota: '',
          fecha_alta: '',
          observaciones: '',
        },
      ],
    })
  })

  test('separador , con comillas y renglones vacíos omitidos', async () => {
    const texto = 'direccion,tarjeta,descripcion\n"Roble, 1",123,"Auto, rojo"\n,,\nPino 2,456,\n'
    const r = await leerArchivo('t.CSV', csv(texto), 'tarjetas')
    expect(r.ok && r.filas.map((f) => [f.__fila, f.direccion, f.tarjeta, f.descripcion])).toEqual([
      ['2', 'Roble, 1', '123', 'Auto, rojo'],
      ['4', 'Pino 2', '456', ''],
    ])
  })

  test('sin columna direccion ⇒ error de archivo', async () => {
    expect(await leerArchivo('x.csv', csv('residente,telefono\nA,1\n'), 'domicilios')).toEqual({
      ok: false,
      error: 'Falta la columna obligatoria: direccion',
    })
  })

  test('encabezado desconocido ⇒ error de archivo', async () => {
    const r = await leerArchivo('x.csv', csv('direccion,color\nA,rojo\n'), 'domicilios')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('Columnas no reconocidas: color')
  })

  test('más de 5,000 filas ⇒ error', async () => {
    const r = await leerArchivo('x.csv', csv('direccion\n' + 'A\n'.repeat(5001)), 'domicilios')
    expect(r).toEqual({ ok: false, error: 'El archivo excede 5,000 filas' })
  })

  test('exactamente 5,000 filas ⇒ ok', async () => {
    const r = await leerArchivo('x.csv', csv('direccion\n' + 'A\n'.repeat(5000)), 'domicilios')
    expect(r.ok && r.filas.length).toBe(5000)
  })

  test('más de 5 MB ⇒ error', async () => {
    const r = await leerArchivo('x.csv', new ArrayBuffer(5 * 1024 * 1024 + 1), 'domicilios')
    expect(r).toEqual({ ok: false, error: 'El archivo excede 5 MB' })
  })

  test('extensión no soportada', async () => {
    expect((await leerArchivo('x.xls', csv('direccion\nA'), 'domicilios')).ok).toBe(false)
  })
})

describe('leerArchivo Excel', () => {
  test('teléfono y tarjeta numéricos sin .0 ni notación científica; fecha; primera hoja', async () => {
    const datos = await xlsx([
      ['DIRECCION', 'Residente', 'telefono', 'Fecha Alta'],
      ['  roble 1 ', 'Juan', 6141234567, new Date(Date.UTC(2026, 0, 15))],
    ])
    const r = await leerArchivo('d.xlsx', datos, 'domicilios')
    expect(r.ok && r.filas[0]).toMatchObject({ direccion: 'roble 1', telefono: '6141234567', fecha_alta: '2026-01-15' })

    const libro = await xlsx([
      ['direccion', 'tarjeta'],
      ['A', 4294967295],
      ['B', 1e21],
    ])
    const t = await leerArchivo('t.xlsx', libro, 'tarjetas')
    expect(t.ok && t.filas.map((f) => f.tarjeta)).toEqual(['4294967295', '1000000000000000000000'])
  })

  test('fórmula sin resultado ⇒ vacío; hipervínculo con texto enriquecido ⇒ texto plano', async () => {
    const libro = await xlsx([
      ['direccion', 'tarjeta', 'descripcion'],
      [
        { formula: 'A1&"x"' },
        { formula: '1+1', result: 2 },
        { text: { richText: [{ text: 'Au' }, { text: 'to' }] }, hyperlink: 'https://example.com' },
      ],
    ])
    const r = await leerArchivo('t.xlsx', libro, 'tarjetas')
    expect(r.ok && r.filas[0]).toMatchObject({ direccion: '', tarjeta: '2', descripcion: 'Auto' })
  })

  test('sin columna direccion ⇒ error', async () => {
    const r = await leerArchivo('t.xlsx', await xlsx([['tarjeta'], [1]]), 'tarjetas')
    expect(r.ok).toBe(false)
  })

  test('archivo dañado ⇒ error', async () => {
    expect(await leerArchivo('t.xlsx', csv('no es zip'), 'tarjetas')).toEqual({
      ok: false,
      error: 'No se pudo leer el archivo de Excel',
    })
  })
})

describe('plantilla', () => {
  test.each(['domicilios', 'tarjetas', 'controles'] as const)('%s se lee con su fila de ejemplo', async (tipo) => {
    const r = await leerArchivo('p.xlsx', await plantilla(tipo), tipo)
    expect(r.ok && r.filas.length).toBe(1)
  })
})
