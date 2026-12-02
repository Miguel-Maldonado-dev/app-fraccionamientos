import { describe, expect, it, vi } from 'vitest'
import { numeroDePagina, paginar } from './paginar'

function fuente(total: number) {
  return vi.fn(async (desde: number, hasta: number) => ({
    data: Array.from({ length: Math.max(0, Math.min(hasta + 1, total) - desde) }, (_, i) => desde + i),
    count: total,
    error: null,
  }))
}

describe('paginar', () => {
  it('pide el rango de la página y calcula el total', async () => {
    const c = fuente(120)
    const r = await paginar(c, 2)
    expect(c).toHaveBeenCalledWith(50, 99)
    expect(r).toMatchObject({ total: 120, pagina: 2, paginas: 3 })
    expect(r.filas).toHaveLength(50)
  })

  it('ajusta una página fuera de rango a la última', async () => {
    const c = fuente(120)
    const r = await paginar(c, 9)
    expect(c).toHaveBeenLastCalledWith(100, 149)
    expect(r).toMatchObject({ pagina: 3, paginas: 3 })
    expect(r.filas).toHaveLength(20)
  })

  it('sin filas devuelve una página vacía', async () => {
    const r = await paginar(fuente(0), 4)
    expect(r).toEqual({ filas: [], total: 0, pagina: 1, paginas: 1 })
  })

  it('respeta el tamaño y lanza errores', async () => {
    expect((await paginar(fuente(25), 1, 10)).paginas).toBe(3)
    await expect(paginar(async () => ({ data: null, count: null, error: { message: 'x' } }), 1)).rejects.toThrow('x')
  })
})

describe('numeroDePagina', () => {
  it('normaliza valores inválidos a 1', () => {
    expect(numeroDePagina(undefined)).toBe(1)
    expect(numeroDePagina('abc')).toBe(1)
    expect(numeroDePagina('-3')).toBe(1)
    expect(numeroDePagina('4')).toBe(4)
    expect(numeroDePagina(['2', '3'])).toBe(2)
  })
})
