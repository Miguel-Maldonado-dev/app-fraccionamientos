import { beforeEach, describe, expect, test, vi } from 'vitest'
import { requireSuperAdmin } from '@/lib/auth/require-role'
import { createClient } from '@/lib/supabase/server'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { guardarLimitesDomicilio } from './limites-actions'
import { mensajeTope, textoConteo } from './limites'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require-role', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/require-role')>()),
  requireSuperAdmin: vi.fn(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 's', email: 's@x.c' } as never)
})

describe('guardarLimitesDomicilio', () => {
  test('rechaza valores fuera de 1..50 sin tocar la base', async () => {
    const r = await guardarLimitesDomicilio(5, { maxResidentes: 51, maxTarjetas: 5, maxControles: 2 })
    expect(r).toEqual({ ok: false, error: 'Debe ser un número entre 1 y 50' })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('actualiza los tres topes del fraccionamiento', async () => {
    const q = fakeQuery({ data: [{ id: 5 }] })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: q }) as never)
    expect((await guardarLimitesDomicilio(5, { maxResidentes: 6, maxTarjetas: 4, maxControles: 3 })).ok).toBe(true)
    expect(callsOf(q, 'update')[0].args).toEqual([{ max_residentes: 6, max_tarjetas: 4, max_controles: 3 }])
    expect(callsOf(q, 'eq')[0].args).toEqual(['id', 5])
  })
})

describe('textoConteo', () => {
  test('marca el tope alcanzado o excedido', () => {
    expect(textoConteo(1, 5)).toBe('1 de 5')
    expect(textoConteo(5, 5)).toBe('5 de 5 (máximo alcanzado)')
    expect(textoConteo(7, 5)).toBe('7 de 5 (máximo alcanzado)')
  })
})

describe('mensajeTope', () => {
  test('solo devuelve el mensaje del trigger de tope', () => {
    expect(mensajeTope({ code: 'P0001', message: 'Este domicilio ya tiene el máximo de tarjetas (5).' })).toBe(
      'Este domicilio ya tiene el máximo de tarjetas (5).',
    )
    expect(mensajeTope({ code: 'P0001', message: 'otra cosa' })).toBeNull()
    expect(mensajeTope({ code: '23505', message: 'Este domicilio ya tiene el máximo de x' })).toBeNull()
    expect(mensajeTope(null)).toBeNull()
  })
})
