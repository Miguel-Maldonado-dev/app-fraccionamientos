import { describe, expect, test, vi } from 'vitest'
import { buscarDomiciliosVigilancia, listDomiciliosVigilancia } from './vigilancia'

const fila = (id: number, total: number) => ({
  domicilio_id: id,
  direccion: `Casa ${id}`,
  residente_principal: null,
  telefono_mascara: null,
  tiene_telefono: false,
  acceso_activo: true,
  es_servicio: false,
  total,
})

describe('listDomiciliosVigilancia', () => {
  test('pide la página con p_desde y p_limite y usa el total de la RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [fila(51, 120)], error: null })
    const r = await listDomiciliosVigilancia({ rpc } as never, ' casa ', 2)
    expect(rpc).toHaveBeenCalledWith('domicilios_vigilancia', { p_busqueda: 'casa', p_desde: 50, p_limite: 50 })
    expect(r).toMatchObject({ total: 120, pagina: 2, paginas: 3 })
    expect(r.filas[0]).toMatchObject({ domicilioId: 51, direccion: 'Casa 51' })
  })

  test('una página fuera de rango se ajusta a la última', async () => {
    const rpc = vi
      .fn()
      .mockResolvedValueOnce({ data: [], error: null })
      .mockResolvedValueOnce({ data: [fila(1, 60)], error: null })
      .mockResolvedValueOnce({ data: [fila(51, 60)], error: null })
    const r = await listDomiciliosVigilancia({ rpc } as never, null, 9)
    expect(rpc.mock.calls[2][1]).toMatchObject({ p_desde: 50 })
    expect(r).toMatchObject({ pagina: 2, paginas: 2, total: 60 })
  })

  test('sin domicilios', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null })
    expect(await listDomiciliosVigilancia({ rpc } as never, null)).toEqual({ filas: [], total: 0, pagina: 1, paginas: 1 })
  })

  test('propaga el error', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(listDomiciliosVigilancia({ rpc } as never, null)).rejects.toThrow('boom')
  })
})

describe('buscarDomiciliosVigilancia', () => {
  test('pide como máximo 50', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [fila(1, 1)], error: null })
    await buscarDomiciliosVigilancia({ rpc } as never, 'lago')
    expect(rpc).toHaveBeenCalledWith('domicilios_vigilancia', { p_busqueda: 'lago', p_desde: 0, p_limite: 50 })
  })
})

describe('cuentas de servicio en vigilancia', () => {
  test('la búsqueda las incluye y marca esServicio', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ ...fila(1, 2), es_servicio: true }, fila(2, 2)], error: null })
    const filas = await buscarDomiciliosVigilancia({ rpc } as never, null)
    expect(filas.map((f) => [f.domicilioId, f.esServicio])).toEqual([[1, true], [2, false]])
  })

  test('la lista paginada también marca esServicio', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [{ ...fila(1, 1), es_servicio: true }], error: null })
    const r = await listDomiciliosVigilancia({ rpc } as never, null)
    expect(r.filas[0].esServicio).toBe(true)
  })
})

