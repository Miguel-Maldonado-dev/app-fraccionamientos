// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase, type FakeQuery } from '@/test/fake-query'

const autenticar = vi.fn()
const admin = vi.fn()
const createClient = vi.fn()
vi.mock('server-only', () => ({}))
vi.mock('@supabase/supabase-js', () => ({ createClient: (...a: unknown[]) => createClient(...a) }))
vi.mock('@/lib/app-auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/app-auth')>()),
  autenticarResidente: (r: Request) => autenticar(r),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin() }))
vi.mock('@/lib/supabase/env', () => ({ SUPABASE_URL: 'http://sb', SUPABASE_KEY: 'anon' }))

import { POST } from './route'

const TEMPORAL = 'Abc234defg'
const call = (body: unknown) =>
  POST(new Request('http://x/api/app/password', { method: 'POST', body: JSON.stringify(body) }))

let cuentas: FakeQuery[]
let updateUserById: ReturnType<typeof vi.fn>
let signIn: ReturnType<typeof vi.fn>
let signOut: ReturnType<typeof vi.fn>

/** `actual` es la contraseña vigente de la cuenta (la temporal mientras está marcada). */
function escenario({ marcada = true, actual = TEMPORAL, errMarca = 0 } = {}) {
  autenticar.mockResolvedValue({ ok: true, userId: 'u1', supabase: {} })
  const updates = Array.from({ length: 2 }, (_, i) => fakeQuery(i < errMarca ? { error: { message: 'x' } } : {}))
  cuentas = [fakeQuery({ data: { debe_cambiar_password: marcada } }), ...updates]
  updateUserById = vi.fn().mockResolvedValue({ data: {}, error: null })
  admin.mockReturnValue(
    fakeSupabase(
      { cuentas_residente: cuentas },
      {
        auth: {
          admin: {
            getUserById: vi.fn().mockResolvedValue({ data: { user: { email: '3300000001@x.local' } }, error: null }),
            updateUserById,
          },
        },
      },
    ),
  )
  const ok = { data: { session: { access_token: 'v' } }, error: null }
  const ko = { data: { session: null }, error: { status: 400, message: 'Invalid login credentials' } }
  signIn = vi.fn(async ({ password }: { password: string }) => (password === actual ? ok : ko))
  signOut = vi.fn().mockResolvedValue({ error: null })
  createClient.mockReturnValue({ auth: { signInWithPassword: signIn, signOut } })
}

describe('POST /api/app/password', () => {
  beforeEach(() => vi.clearAllMocks())

  it('propaga el fallo de autenticación', async () => {
    autenticar.mockResolvedValue({ ok: false, status: 401 })
    expect((await call({ nueva: 'nuevaClave1' })).status).toBe(401)
  })

  it('solo con la nueva: cambia la contraseña y quita la marca (no pide la temporal)', async () => {
    escenario()
    const res = await call({ nueva: 'nuevaClave1' })
    expect(res.status).toBe(204)
    // Solo se intenta entrar con la nueva para comprobar que es distinta.
    expect(signIn).toHaveBeenCalledTimes(1)
    expect(signIn).toHaveBeenCalledWith({ email: '3300000001@x.local', password: 'nuevaClave1' })
    expect(updateUserById).toHaveBeenCalledWith('u1', { password: 'nuevaClave1' })
    expect(callsOf(cuentas[1], 'update')[0].args[0]).toEqual({ debe_cambiar_password: false })
    expect(callsOf(cuentas[1], 'eq')[0].args).toEqual(['user_id', 'u1'])
  })

  it('rechaza menos de 8 caracteres sin cambiar nada', async () => {
    escenario()
    const res = await call({ nueva: 'corta' })
    expect(res.status).toBe(400)
    expect(updateUserById).not.toHaveBeenCalled()
  })

  it('rechaza la misma contraseña temporal', async () => {
    escenario()
    const res = await call({ nueva: TEMPORAL })
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'La nueva contraseña debe ser distinta de la temporal' })
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(updateUserById).not.toHaveBeenCalled()
  })

  it('cuenta sin contraseña temporal ⇒ 409 y no cambia nada', async () => {
    escenario({ marcada: false })
    const res = await call({ nueva: 'nuevaClave1' })
    expect(res.status).toBe(409)
    expect(signIn).not.toHaveBeenCalled()
    expect(updateUserById).not.toHaveBeenCalled()
  })

  it('reintenta una vez quitar la marca si falla', async () => {
    escenario({ errMarca: 1 })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await call({ nueva: 'nuevaClave1' })).status).toBe(204)
  })

  it('400 con cuerpo inválido', async () => {
    escenario()
    expect((await call({ nueva: 5 })).status).toBe(400)
  })
})
