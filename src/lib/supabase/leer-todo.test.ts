import { describe, expect, it, vi } from 'vitest'
import { leerTodo } from './leer-todo'

const filas = (n: number, desde = 0) => Array.from({ length: n }, (_, i) => desde + i)

describe('leerTodo', () => {
  it('lee varias páginas de 1,000 hasta una incompleta', async () => {
    const consulta = vi
      .fn()
      .mockResolvedValueOnce({ data: filas(1000), error: null })
      .mockResolvedValueOnce({ data: filas(1000, 1000), error: null })
      .mockResolvedValueOnce({ data: filas(5, 2000), error: null })
    const r = await leerTodo(consulta)
    expect(r).toHaveLength(2005)
    expect(consulta.mock.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]])
  })

  it('con exactamente 1,000 filas pide una página más', async () => {
    const consulta = vi
      .fn()
      .mockResolvedValueOnce({ data: filas(1000), error: null })
      .mockResolvedValueOnce({ data: [], error: null })
    expect(await leerTodo(consulta)).toHaveLength(1000)
    expect(consulta).toHaveBeenCalledTimes(2)
  })

  it('lanza el error de la consulta', async () => {
    await expect(leerTodo(async () => ({ data: null, error: { message: 'boom' } }))).rejects.toThrow('boom')
  })
})
