import { beforeEach, describe, expect, test, vi } from 'vitest'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { AuthorizationError, requireSuperAdmin } from '@/lib/auth/require-role'
import { createClient } from '@/lib/supabase/server'
import { eliminarCuentaSiSinDomicilios } from '@/features/residentes/cuentas'
import { eliminarFraccionamiento, resumenEliminarFraccionamiento } from './eliminar-actions'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/residentes/cuentas', () => ({ eliminarCuentaSiSinDomicilios: vi.fn() }))
vi.mock('@/lib/auth/require-role', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/require-role')>()),
  requireSuperAdmin: vi.fn(),
}))

const rpc = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 'sa', email: 'x@y.z' })
  vi.mocked(createClient).mockResolvedValue({ rpc } as never)
  vi.mocked(eliminarCuentaSiSinDomicilios).mockResolvedValue(true)
})

describe('eliminarFraccionamiento', () => {
  test('sin ser super admin ⇒ sin permiso y sin tocar la base', async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await eliminarFraccionamiento(7)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('activo ⇒ mensaje para desactivarlo', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'x' } })
    expect(await eliminarFraccionamiento(7)).toEqual({
      ok: false,
      error: 'Desactiva el fraccionamiento antes de eliminarlo.',
    })
    expect(eliminarCuentaSiSinDomicilios).not.toHaveBeenCalled()
  })

  test('borra y luego intenta borrar cada cuenta devuelta; un fallo de cuenta no rompe', async () => {
    rpc.mockResolvedValue({ data: ['u1', 'u2'], error: null })
    vi.mocked(eliminarCuentaSiSinDomicilios).mockRejectedValueOnce(new Error('auth'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await eliminarFraccionamiento(7)).toEqual({ ok: true, data: { cuentasSinBorrar: 1 } })
    expect(rpc).toHaveBeenCalledWith('eliminar_fraccionamiento', { p_fraccionamiento_id: 7 })
    expect(vi.mocked(eliminarCuentaSiSinDomicilios).mock.calls.map((c) => c[1])).toEqual(['u1', 'u2'])
    log.mockRestore()
  })
})

test('personal con registros en otro fraccionamiento (23503) ⇒ mensaje claro', async () => {
  rpc.mockResolvedValue({ data: null, error: { code: '23503', message: 'fk' } })
  const r = await eliminarFraccionamiento(7)
  expect(r.ok).toBe(false)
  expect(!r.ok && r.error).toMatch(/otro fraccionamiento/)
})

describe('resumenEliminarFraccionamiento', () => {
  test('devuelve el resumen de la base', async () => {
    rpc.mockResolvedValue({ data: { nombre: 'X', activo: false, domicilios: 1 }, error: null })
    expect(await resumenEliminarFraccionamiento(7)).toEqual({ ok: true, data: { nombre: 'X', activo: false, domicilios: 1 } })
  })
})
