import { describe, expect, test } from 'vitest'
import { fakeQuery, fakeSupabase } from '@/test/fake-query'
import { esMetodoEnLinea, METODO_EN_LINEA, metodosManuales } from './metodos'

describe('metodosManuales', () => {
  test('oculta Tarjeta (en línea) y conserva los demás', () => {
    const lista = [{ id: 1, name: 'Efectivo' }, { id: 9, name: METODO_EN_LINEA }, { id: 2, name: 'Transferencia' }]
    expect(metodosManuales(lista).map((m) => m.id)).toEqual([1, 2])
  })
})

describe('esMetodoEnLinea', () => {
  test('true solo para Tarjeta (en línea)', async () => {
    expect(await esMetodoEnLinea(fakeSupabase({ metodos_pago: fakeQuery({ data: { name: METODO_EN_LINEA } }) }), 9)).toBe(true)
    expect(await esMetodoEnLinea(fakeSupabase({ metodos_pago: fakeQuery({ data: { name: 'Efectivo' } }) }), 1)).toBe(false)
  })
})
