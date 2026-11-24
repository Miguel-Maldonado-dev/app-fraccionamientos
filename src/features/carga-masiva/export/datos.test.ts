import { describe, expect, it } from 'vitest'
import type { FilaPrevia } from '../tipos'
import { csv, csvErrores, datosClave, filasCredenciales, nombreArchivo } from './datos'

const dom = (fila: number, estado: FilaPrevia['estado'], motivo?: string): FilaPrevia => ({
  fila,
  estado,
  motivo,
  advertencias: estado === 'error' ? ['Revisar'] : [],
  datos: { direccion: 'ROBLE 1', residente: 'Ana', telefono: '6141234567', tipoCuotaId: null, fechaAlta: '2026-01-01', observaciones: null },
})

describe('export/datos', () => {
  it('csv con BOM y celdas entre comillas', () => {
    expect(csv(['a', 'b'], [['x,y', 'di "hola"']])).toBe('﻿a,b\r\n"x,y","di ""hola"""\r\n')
  })

  it('csvErrores solo incluye filas con error', () => {
    const texto = csvErrores('domicilios', [dom(2, 'crear'), dom(3, 'error', 'Dirección duplicada en el archivo')])
    const lineas = texto.trim().split('\r\n')
    expect(lineas).toHaveLength(2)
    expect(lineas[1]).toBe('3,Dirección duplicada en el archivo,Revisar,ROBLE 1 · Ana · 6141234567')
  })

  it('datosClave de tarjetas y controles', () => {
    expect(datosClave('tarjetas', { ...dom(2, 'crear'), datos: { direccion: 'A', domicilioId: 1, numero: '99', descripcion: null } })).toBe('A · Tarjeta 99')
    expect(
      datosClave('controles', {
        ...dom(2, 'crear'),
        datos: { direccion: 'A', domicilioId: 1, botones: [{ boton: 0, rf_code: 5 }, { boton: 2, rf_code: 7 }], descripcion: null },
      }),
    ).toBe('A · B1: 5, B3: 7')
  })

  it('nombreArchivo y credenciales con nota', () => {
    expect(nombreArchivo('carga-domicilios', 'Lago Amadeo', '2026-11-20', 'xlsx')).toBe('carga-domicilios-lago-amadeo-2026-11-20.xlsx')
    expect(
      filasCredenciales([
        { direccion: 'A', residente: 'Ana', usuario: '6141234567', password: 'abcDEF2345' },
        { direccion: 'B', residente: 'Ana', usuario: '6141234567', password: null, nota: 'Misma cuenta que A' },
      ]),
    ).toEqual([
      ['A', 'Ana', '6141234567', 'abcDEF2345'],
      ['B', 'Ana', '6141234567', 'Misma cuenta que A'],
    ])
  })
})
