import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { leerFiltrosPagos } from './filtros'
import { opcionesPagos, paginarPagos, resumenPagos } from './queries'

function fake() {
  const range = vi.fn(async () => ({ data: [{ id: 1 }], count: 51, error: null }))
  const single = vi.fn(async (): Promise<{ data: unknown; error: null }> => ({ data: { total: 51, importe: 900, extras: 2 }, error: null }))
  const q = { order: vi.fn(() => q), range, single }
  const rpc = vi.fn((..._a: unknown[]) => q)
  return { rpc, range, single, supabase: { rpc } as unknown as SupabaseClient<Database> }
}

describe('pagos paginados en el servidor', () => {
  const f = leerFiltrosPagos({ q: 'calle', anio: '2026', concepto: 'Mensual' })

  it('lee los filtros de la URL', () => {
    expect(f).toEqual({ query: 'calle', anio: 2026, mes: null, concepto: 'Mensual' })
  })

  it('pide la página con .range() a buscar_pagos', async () => {
    const { rpc, range, supabase } = fake()
    const p = await paginarPagos(supabase, f, 2)
    expect(rpc).toHaveBeenCalledWith('buscar_pagos', { p_q: 'calle', p_anio: 2026, p_mes: undefined, p_concepto: 'Mensual' }, { count: 'exact' })
    expect(range).toHaveBeenCalledWith(50, 99)
    expect(p).toMatchObject({ total: 51, pagina: 2, paginas: 2 })
  })

  it('totales y opciones vienen de SQL', async () => {
    const { rpc, single, supabase } = fake()
    expect(await resumenPagos(supabase, f)).toEqual({ total: 51, importe: 900, extras: 2 })
    expect(rpc).toHaveBeenCalledWith('resumen_pagos', { p_q: 'calle', p_anio: 2026, p_mes: undefined, p_concepto: 'Mensual' })
    single.mockResolvedValueOnce({ data: { anios: [2026, 2025], conceptos: ['Mensual'] }, error: null })
    expect(await opcionesPagos(supabase)).toEqual({ anios: [2026, 2025], conceptos: ['Mensual'] })
  })
})
