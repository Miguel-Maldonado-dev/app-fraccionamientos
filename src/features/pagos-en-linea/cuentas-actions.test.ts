import { beforeEach, describe, expect, test, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { AuthorizationError, requireSuperAdmin, requireSuperAdminEstricto } from '@/lib/auth/require-role'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { clienteStripe } from '@/lib/stripe/cliente'
import { createClient } from '@/lib/supabase/server'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import {
  actualizarEstadoStripe,
  desconectarStripe,
  generarEnlaceAltaStripe,
  guardarComision,
  guardarComisionConsola,
  guardarTarifaStripe,
} from './cuentas-actions'
import { MSG_STRIPE_ERROR } from './cuentas'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers({ host: 'localhost:3000' })) }))
vi.mock('@/lib/stripe/cliente', () => ({ clienteStripe: vi.fn() }))
vi.mock('@/lib/auth/require-role', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/require-role')>()),
  requireSuperAdmin: vi.fn(),
  requireSuperAdminEstricto: vi.fn(),
}))
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: vi.fn(), getTenantContext: vi.fn() }))

const stripe = {
  accounts: { retrieve: vi.fn() },
  accountLinks: { create: vi.fn() },
  v2: { core: { accounts: { create: vi.fn() } } },
}

function usar(cuentas: ReturnType<typeof fakeQuery> | ReturnType<typeof fakeQuery>[], ajustes = fakeQuery()) {
  vi.mocked(createClient).mockResolvedValue(fakeSupabase({ stripe_cuentas: cuentas, ajustes_plataforma: ajustes }) as never)
}

beforeEach(() => {
  vi.clearAllMocks()
  delete process.env.PUBLIC_SITE_URL
  vi.mocked(clienteStripe).mockReturnValue(stripe as never)
  vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 'sa', email: 'sa@x' })
  vi.mocked(requireSuperAdminEstricto).mockResolvedValue({ id: 'sa', email: 'sa@x' })
  stripe.v2.core.accounts.create.mockResolvedValue({ id: 'acct_nuevo' })
  stripe.accountLinks.create.mockResolvedValue({ url: 'https://connect.stripe.com/setup/x' })
})

describe('generarEnlaceAltaStripe', () => {
  test('sin super admin estricto (soporte): sin permiso y sin llamar a Stripe', async () => {
    vi.mocked(requireSuperAdminEstricto).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await generarEnlaceAltaStripe(5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(stripe.v2.core.accounts.create).not.toHaveBeenCalled()
  })

  test('soporte tampoco desconecta, actualiza ni cambia la comisión', async () => {
    vi.mocked(requireSuperAdminEstricto).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await desconectarStripe(5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await actualizarEstadoStripe(5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await guardarComisionConsola(5, 'residente')).toEqual({ ok: false, error: MSG_NO_PERMISO })
  })

  test('sin cuenta: crea Standard MX, guarda la fila y genera el enlace hacia la consola', async () => {
    const leer = fakeQuery({ data: null })
    const insertar = fakeQuery()
    usar([leer, insertar])
    process.env.PUBLIC_SITE_URL = 'https://app.weadmi.mx/'
    expect(await generarEnlaceAltaStripe(5)).toEqual({ ok: true, data: { url: 'https://connect.stripe.com/setup/x' } })
    expect(stripe.v2.core.accounts.create).toHaveBeenCalledWith(expect.objectContaining({
        identity: { country: 'mx' },
        dashboard: 'full',
        defaults: expect.objectContaining({ responsibilities: { fees_collector: 'stripe', losses_collector: 'stripe' } }),
      }))
    expect(callsOf(insertar, 'insert')[0].args[0]).toEqual({ fraccionamiento_id: 5, cuenta_id: 'acct_nuevo' })
    expect(stripe.accountLinks.create).toHaveBeenCalledWith({
      account: 'acct_nuevo',
      type: 'account_onboarding',
      return_url: 'https://app.weadmi.mx/admin/fraccionamientos/5?tab=cobro&stripe=retorno',
      refresh_url: 'https://app.weadmi.mx/admin/fraccionamientos/5?tab=cobro&stripe=refrescar',
    })
    expect(revalidatePath).toHaveBeenCalledWith('/admin/fraccionamientos/5')
  })

  test('con cuenta: no crea otra y usa el origen de la petición sin PUBLIC_SITE_URL', async () => {
    usar(fakeQuery({ data: { cuenta_id: 'acct_1' } }))
    expect((await generarEnlaceAltaStripe(5)).ok).toBe(true)
    expect(stripe.v2.core.accounts.create).not.toHaveBeenCalled()
    expect(stripe.accountLinks.create).toHaveBeenCalledWith(
      expect.objectContaining({ account: 'acct_1', return_url: 'http://localhost:3000/admin/fraccionamientos/5?tab=cobro&stripe=retorno' }),
    )
  })

  test('error de Stripe → mensaje amigable', async () => {
    usar(fakeQuery({ data: { cuenta_id: 'acct_1' } }))
    stripe.accountLinks.create.mockRejectedValue(Object.assign(new Error('x'), { type: 'StripeConnectionError' }))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await generarEnlaceAltaStripe(5)).toEqual({ ok: false, error: MSG_STRIPE_ERROR })
  })
})

describe('actualizarEstadoStripe', () => {
  test('lee charges_enabled y actualiza la fila', async () => {
    const leer = fakeQuery({ data: { cuenta_id: 'acct_1', cobros_habilitados: false } })
    const actualizar = fakeQuery()
    usar([leer, actualizar])
    stripe.accounts.retrieve.mockResolvedValue({ charges_enabled: true })
    expect(await actualizarEstadoStripe(5)).toEqual({ ok: true, data: { activa: true } })
    expect(stripe.accounts.retrieve).toHaveBeenCalledWith('acct_1')
    expect(callsOf(actualizar, 'update')[0].args[0]).toEqual({ cobros_habilitados: true })
  })

  test('sin cuenta → falla sin llamar a Stripe', async () => {
    usar(fakeQuery({ data: null }))
    expect((await actualizarEstadoStripe(5)).ok).toBe(false)
    expect(stripe.accounts.retrieve).not.toHaveBeenCalled()
  })
})

test('desconectarStripe borra la fila del fraccionamiento sin tocar Stripe', async () => {
  const q = fakeQuery()
  usar(q)
  expect(await desconectarStripe(5)).toEqual({ ok: true, data: undefined })
  expect(callsOf(q, 'delete')).toHaveLength(1)
  expect(callsOf(q, 'eq')[0].args).toEqual(['fraccionamiento_id', 5])
  expect(clienteStripe).not.toHaveBeenCalled()
})

describe('comisión', () => {
  test('consola: valida el valor y actualiza', async () => {
    const q = fakeQuery({ data: [{ fraccionamiento_id: 5 }] })
    usar(q)
    expect((await guardarComisionConsola(5, 'otro')).ok).toBe(false)
    expect(await guardarComisionConsola(5, 'residente')).toEqual({ ok: true, data: undefined })
    expect(callsOf(q, 'update')[0].args[0]).toEqual({ comision_a_cargo: 'residente' })
  })

  test('administrador: su fraccionamiento; un tesorero no puede', async () => {
    const q = fakeQuery({ data: [{ fraccionamiento_id: 7 }] })
    usar(q)
    const usuario = (roleName: string) =>
      ({ id: 'u1', email: 'a@b.c', userName: 'Ana', roleName, isActive: true, fraccionamientoId: 7 }) as never
    vi.mocked(getCurrentUser).mockResolvedValue(usuario('tesorero'))
    expect(await guardarComision('residente')).toEqual({ ok: false, error: MSG_NO_PERMISO })
    vi.mocked(getCurrentUser).mockResolvedValue(usuario('administrador'))
    expect(await guardarComision('residente')).toEqual({ ok: true, data: undefined })
    expect(callsOf(q, 'eq')[0].args).toEqual(['fraccionamiento_id', 7])
  })

  test('sin fila → falla', async () => {
    usar(fakeQuery({ data: [] }))
    expect((await guardarComisionConsola(5, 'fraccionamiento')).ok).toBe(false)
  })
})

describe('guardarTarifaStripe', () => {
  test('soporte no puede', async () => {
    vi.mocked(requireSuperAdminEstricto).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await guardarTarifaStripe({ pct: 0.036, fijo: 3 })).toEqual({ ok: false, error: MSG_NO_PERMISO })
  })

  test('valida rangos y guarda redondeado', async () => {
    const q = fakeQuery({ data: [{ id: true }] })
    usar(fakeQuery(), q)
    expect((await guardarTarifaStripe({ pct: -1, fijo: 3 })).ok).toBe(false)
    expect((await guardarTarifaStripe({ pct: 0.04, fijo: Number.NaN })).ok).toBe(false)
    expect(await guardarTarifaStripe({ pct: 0.0360001, fijo: 3.004 })).toEqual({ ok: true, data: undefined })
    expect(callsOf(q, 'update')[0].args[0]).toMatchObject({ stripe_pct: 0.036, stripe_fijo: 3 })
  })
})
