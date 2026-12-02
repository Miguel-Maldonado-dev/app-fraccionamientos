import { describe, expect, test, vi } from 'vitest'
import { callsOf, fakeQuery } from '@/test/fake-query'
import { listUsuarios } from './queries'

const sb = (q: ReturnType<typeof fakeQuery>) => {
  const rpc = vi.fn(() => q)
  return { cliente: { rpc } as never, rpc }
}

describe('listUsuarios', () => {
  test('sin fraccionamiento: estado y búsqueda en el servidor, página de 50 con orden estable', async () => {
    const q = fakeQuery({ data: [{ id: 'u1' }], count: 1 })
    const { cliente, rpc } = sb(q)
    expect(await listUsuarios(cliente, { activos: true, q: 'ana' }, 1)).toEqual({
      filas: [{ id: 'u1' }],
      total: 1,
      pagina: 1,
      paginas: 1,
    })
    expect(rpc).toHaveBeenCalledWith(
      'buscar_usuarios',
      { p_activos: true, p_q: 'ana', p_fraccionamiento_id: undefined },
      { count: 'exact' },
    )
    expect(callsOf(q, 'order').map((c) => c.args[0])).toEqual(['created_at', 'id'])
    expect(callsOf(q, 'range').map((c) => c.args)).toEqual([[0, 49]])
  })

  test('con fraccionamiento (consola) lo pasa a la RPC; la página 3 lee 100–149', async () => {
    const q = fakeQuery({ data: [], count: 120 })
    const { cliente, rpc } = sb(q)
    await listUsuarios(cliente, { activos: false, q: '', fraccionamientoId: 5 }, 3)
    expect(rpc).toHaveBeenCalledWith(
      'buscar_usuarios',
      { p_activos: false, p_q: undefined, p_fraccionamiento_id: 5 },
      { count: 'exact' },
    )
    expect(callsOf(q, 'range')[0].args).toEqual([100, 149])
  })

  test('propaga el error de lectura', async () => {
    await expect(listUsuarios(sb(fakeQuery({ error: { message: 'boom' } })).cliente, { activos: true, q: '' }, 1)).rejects.toThrow(
      'No se pudieron leer los usuarios: boom',
    )
  })
})
