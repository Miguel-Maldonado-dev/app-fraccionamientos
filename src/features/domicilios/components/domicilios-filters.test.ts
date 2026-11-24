import { describe, expect, test } from 'vitest'
import type { DomicilioInfo } from '../queries'
import { domiciliosMetrics, filterDomicilios, opcionesTipoCuota, SIN_TIPO_CUOTA } from './domicilios-filters'

const row = (o: Partial<DomicilioInfo>): DomicilioInfo => ({
  id: 1,
  direccion: 'AMADEO 1',
  fecha_alta: '2026-01-05',
  observaciones: null,
  residente_principal: 'Ana',
  id_concepto: null,
  tipo_cuota: null,
  medios: null,
  estatus: 'Al corriente',
  acceso: null,
  acceso_manual: false,
  ...o,
})
const base = { query: '', estatus: null }

describe('filterDomicilios', () => {
  test('filtra por acceso aplicado y por ajuste manual', () => {
    const rows = [
      row({ id: 1, acceso: 'Activo' }),
      row({ id: 2, acceso: 'Inactivo', acceso_manual: true }),
      row({ id: 3, acceso: 'Sin sincronizar' }),
    ]
    expect(filterDomicilios(rows, { ...base, acceso: 'Inactivo' }).map((r) => r.id)).toEqual([2])
    expect(filterDomicilios(rows, { ...base, acceso: 'Sin sincronizar' }).map((r) => r.id)).toEqual([3])
    expect(filterDomicilios(rows, { ...base, acceso: 'manual' }).map((r) => r.id)).toEqual([2])
  })
  test('filtra por tipo de cuota y por "Sin asignar"', () => {
    const rows = [row({ id: 1, tipo_cuota: 'Mensual' }), row({ id: 2, tipo_cuota: 'Lote' }), row({ id: 3 })]
    expect(filterDomicilios(rows, { ...base, tipoCuota: 'Lote' }).map((r) => r.id)).toEqual([2])
    expect(filterDomicilios(rows, { ...base, tipoCuota: SIN_TIPO_CUOTA }).map((r) => r.id)).toEqual([3])
    expect(filterDomicilios(rows, { ...base, tipoCuota: null })).toHaveLength(3)
  })
  test('opciones de tipo de cuota: únicas, ordenadas y "Sin asignar" al final', () => {
    const rows = [row({ tipo_cuota: 'Mensual' }), row({ tipo_cuota: 'Lote' }), row({ tipo_cuota: 'Mensual' }), row({})]
    expect(opcionesTipoCuota(rows)).toEqual([
      { value: 'Lote', label: 'Lote' },
      { value: 'Mensual', label: 'Mensual' },
      { value: SIN_TIPO_CUOTA, label: 'Sin asignar' },
    ])
  })
  test('estatus Moroso deja solo morosos', () => {
    const rows = [row({ id: 1 }), row({ id: 2, estatus: 'Moroso' })]
    expect(filterDomicilios(rows, { ...base, estatus: 'Moroso' }).map((r) => r.id)).toEqual([2])
  })
  test('busca residente sin acentos', () => {
    const rows = [row({ id: 1 }), row({ id: 2, residente_principal: 'Ever Hernandez' })]
    expect(filterDomicilios(rows, { ...base, query: 'hernández' }).map((r) => r.id)).toEqual([2])
  })
})

describe('domiciliosMetrics', () => {
  test('vacío', () => {
    expect(domiciliosMetrics([])).toEqual({
      total: 0, alCorriente: 0, morosos: 0, pctAlCorriente: null, pctMorosos: null,
    })
  })
  test('porcentajes', () => {
    const rows = [
      ...Array.from({ length: 152 }, () => row({})),
      ...Array.from({ length: 6 }, () => row({ estatus: 'Moroso' })),
    ]
    const m = domiciliosMetrics(rows)
    expect(m.pctAlCorriente).toBe(96.2)
    expect(m.pctMorosos).toBe(3.8)
  })
})
