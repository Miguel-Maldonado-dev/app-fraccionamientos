import { beforeEach, describe, expect, test, vi } from 'vitest'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { altaUsuario } from '@/features/usuarios/alta'
import { cambiarEstadoUsuarioConsola, crearUsuarioConsola, restablecerPasswordConsola } from './actions'

const getTenantContext = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/usuarios/alta', () => ({ altaUsuario: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/tenant-context')>()),
  getTenantContext: () => getTenantContext(),
}))

const ctx = (rol: 'super_admin' | 'soporte') => ({
  userId: 'yo',
  email: 'yo@x.mx',
  perfil: { nombre: 'Yo', email: 'yo@x.mx', rol, activo: true, fraccionamientoId: null },
  fraccionamiento: null,
})
const nuevo = { nombre: 'ana ruiz', email: 'Ana@X.mx', password: 'segura123', rol: 'soporte' as const }

beforeEach(() => {
  vi.clearAllMocks()
  getTenantContext.mockResolvedValue(ctx('super_admin'))
})

describe('usuarios de consola', () => {
  test('soporte no puede crear, cambiar estado ni restablecer', async () => {
    getTenantContext.mockResolvedValue(ctx('soporte'))
    expect(await crearUsuarioConsola(nuevo)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await cambiarEstadoUsuarioConsola('x', false)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await restablecerPasswordConsola('x', 'segura123')).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(altaUsuario).not.toHaveBeenCalled()
    expect(createClient).not.toHaveBeenCalled()
  })

  test('super admin crea usuario de consola sin fraccionamiento', async () => {
    vi.mocked(createAdminClient).mockReturnValue({} as never)
    vi.mocked(altaUsuario).mockResolvedValue({ ok: true, id: 'n1' })
    expect(await crearUsuarioConsola(nuevo)).toEqual({ ok: true, data: undefined })
    expect(vi.mocked(altaUsuario).mock.calls[0][1]).toEqual({
      fraccionamientoId: null,
      rol: 'soporte',
      nombre: 'Ana Ruiz',
      email: 'ana@x.mx',
      password: 'segura123',
    })
  })

  test('contraseña corta ⇒ error sin crear', async () => {
    expect((await crearUsuarioConsola({ ...nuevo, password: 'corta' })).ok).toBe(false)
    expect(altaUsuario).not.toHaveBeenCalled()
  })

  test('no puede desactivarse a sí mismo', async () => {
    expect(await cambiarEstadoUsuarioConsola('yo', false)).toEqual({
      ok: false,
      error: 'No puedes desactivar tu propio usuario.',
    })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('desactiva solo perfiles de consola', async () => {
    const q = fakeQuery({ data: [{ id: 'x' }] })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ perfiles: q }) as never)
    expect((await cambiarEstadoUsuarioConsola('x', false)).ok).toBe(true)
    expect(callsOf(q, 'is')).toContainEqual({ method: 'is', args: ['fraccionamiento_id', null] })
  })

  test('restablecer: solo usuarios de consola', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ perfiles: fakeQuery({ data: null }) }) as never)
    expect(await restablecerPasswordConsola('fracc-user', 'segura123')).toEqual({
      ok: false,
      error: 'El usuario ya no existe. Recarga la página.',
    })
    const updateUserById = vi.fn().mockResolvedValue({ error: null })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ perfiles: fakeQuery({ data: { id: 'x' } }) }) as never)
    vi.mocked(createAdminClient).mockReturnValue({ auth: { admin: { updateUserById } } } as never)
    expect((await restablecerPasswordConsola('x', 'segura123')).ok).toBe(true)
    expect(updateUserById).toHaveBeenCalledWith('x', { password: 'segura123' })
  })
})
