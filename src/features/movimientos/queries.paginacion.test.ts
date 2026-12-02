import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { leerFiltrosMovimientos } from './filtros'
import { listMovimientosFiltrados, listUltimosMovimientos, paginarMovimientos, resumenMovimientos } from './queries'

/** Fake de `rpc(...).order().range()` que sirve `total` filas con ids descendentes. */
function fakeRpc(total: number) {
  const rpc = vi.fn((_fn: string, _args: unknown, _opts?: unknown) => {
    const q = {
      order: vi.fn(() => q),
      range: vi.fn(async (a: number, b: number) => {
        const filas = Array.from({ length: Math.max(0, Math.min(b, total - 1) - a + 1) }, (_, i) => ({ id: total - a - i }))
        return { data: filas, count: total, error: null }
      }),
      single: vi.fn(async () => ({ data: { ingresos: 10, egresos: 4, total: 3 }, error: null })),
    }
    return q
  })
  return { rpc, supabase: { rpc } as unknown as SupabaseClient<Database> }
}

describe('leerFiltrosMovimientos', () => {
  it('lee q, anio, mes y tipo, e ignora valores inválidos', () => {
    expect(leerFiltrosMovimientos({ q: ' luz ', anio: '2026', mes: '3', tipo: '2' })).toEqual({
      query: 'luz', anio: 2026, mes: 3, tipo: 2,
    })
    expect(leerFiltrosMovimientos({ anio: 'x', mes: '13', tipo: '7' })).toEqual({ query: '', anio: null, mes: null, tipo: null })
  })
})

describe('movimientos paginados en el servidor', () => {
  const f = { query: 'luz', anio: 2026, mes: null, tipo: 1 }

  it('pide una página de 50 con los filtros a buscar_movimientos y count exacto', async () => {
    const { rpc, supabase } = fakeRpc(1234)
    const p = await paginarMovimientos(supabase, f, 25)
    expect(rpc).toHaveBeenCalledWith('buscar_movimientos', { p_q: 'luz', p_anio: 2026, p_mes: undefined, p_tipo: 1 }, { count: 'exact' })
    expect(p).toMatchObject({ total: 1234, pagina: 25, paginas: 25 })
    expect(p.filas).toHaveLength(34)
  })

  it('la exportación lee todas las filas filtradas en páginas de 1,000', async () => {
    const { rpc, supabase } = fakeRpc(2500)
    const filas = await listMovimientosFiltrados(supabase, f)
    expect(filas).toHaveLength(2500)
    expect(rpc).toHaveBeenCalledTimes(3)
    expect(rpc.mock.calls[0][0]).toBe('buscar_movimientos')
  })

  it('el resumen viene de resumen_movimientos con los mismos filtros', async () => {
    const { rpc, supabase } = fakeRpc(0)
    expect(await resumenMovimientos(supabase, f)).toEqual({ ingresos: 10, egresos: 4, total: 3 })
    expect(rpc).toHaveBeenCalledWith('resumen_movimientos', { p_q: 'luz', p_anio: 2026, p_mes: undefined, p_tipo: 1 })
  })
})

describe('listUltimosMovimientos', () => {
  it('pide solo `limite` filas', async () => {
    const limit = vi.fn(async () => ({ data: [], error: null }))
    const q = { select: vi.fn(() => q), order: vi.fn(() => q), limit }
    await listUltimosMovimientos({ from: () => q } as unknown as SupabaseClient<Database>, 5)
    expect(limit).toHaveBeenCalledWith(5)
  })
})
