import { beforeEach, describe, expect, test, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { AuthorizationError, requireSuperAdmin, requireSuperAdminEstricto } from '@/lib/auth/require-role'
import { getCurrentUser, getTenantContext } from '@/lib/auth/tenant-context'
import { clienteStripe } from '@/lib/stripe/cliente'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { iniciarOAuth } from './oauth'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import {
  actualizarEstadoStripe,
  conectarCuentaExistenteAdmin,
  conectarCuentaExistenteConsola,
  crearCuentaAdmin,
  generarInvitacionStripe,
  desconectarStripe,
  generarEnlaceAltaStripe,
  guardarComision,
  guardarComisionConsola,
  guardarTarifaStripe,
} from './cuentas-actions'
import { MSG_STRIPE_ERROR, MSG_YA_CONECTADO } from './cuentas'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn(async () => new Headers({ host: 'localhost:3000' })) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('./oauth', () => ({
  iniciarOAuth: vi.fn(async () => 'https://connect.stripe.com/oauth/authorize?x'),
  nuevoToken: vi.fn(() => 'tok123'),
  hashToken: vi.fn((t: string) => `hash_${t}`),
  configOAuth: vi.fn(() => ({ clientId: 'ca_x', secreto: 's' })),
  oauthConfigurado: vi.fn(() => true),
}))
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
  oauth: { deauthorize: vi.fn() },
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
    expect(callsOf(insertar, 'insert')[0].args[0]).toEqual({ fraccionamiento_id: 5, cuenta_id: 'acct_nuevo', origen: 'creada' })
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

  test('fila vinculada: rechaza sin llamar a Stripe', async () => {
    usar(fakeQuery({ data: { cuenta_id: 'acct_1', origen: 'vinculada' } }))
    expect(await generarEnlaceAltaStripe(5)).toEqual({
      ok: false,
      error: 'Esta cuenta está vinculada: su alta se administra desde la cuenta de Stripe del dueño.',
    })
    expect(stripe.accountLinks.create).not.toHaveBeenCalled()
    expect(stripe.v2.core.accounts.create).not.toHaveBeenCalled()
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

const MSG_AVISO = 'Se desconectó, pero no se pudo revocar el permiso en Stripe. Revócalo desde el dashboard de Stripe.'

describe('desconectarStripe', () => {
  const ajustar = (fila: unknown, restantes = 0) => {
    const leer = fakeQuery({ data: fila })
    const borrar = fakeQuery()
    const contar = fakeQuery({ count: restantes })
    usar([leer, borrar])
    vi.mocked(createAdminClient).mockReturnValue(fakeSupabase({ stripe_cuentas: contar }) as never)
    return { borrar, contar }
  }

  beforeEach(() => {
    stripe.oauth.deauthorize.mockResolvedValue({})
  })

  test('vinculada con otra fila de la misma cuenta: borra y no revoca', async () => {
    const { borrar } = ajustar({ cuenta_id: 'acct_1', origen: 'vinculada' }, 1)
    expect(await desconectarStripe(5)).toEqual({ ok: true, data: {} })
    expect(callsOf(borrar, 'delete')).toHaveLength(1)
    expect(callsOf(borrar, 'eq')[0].args).toEqual(['fraccionamiento_id', 5])
    expect(stripe.oauth.deauthorize).not.toHaveBeenCalled()
  })

  test('última fila vinculada: revoca con client_id y stripe_user_id', async () => {
    ajustar({ cuenta_id: 'acct_1', origen: 'vinculada' }, 0)
    expect((await desconectarStripe(5)).ok).toBe(true)
    expect(stripe.oauth.deauthorize).toHaveBeenCalledWith({ client_id: 'ca_x', stripe_user_id: 'acct_1' })
  })

  test('si Stripe dice que ya no estaba autorizada, igual queda desconectada', async () => {
    ajustar({ cuenta_id: 'acct_1', origen: 'vinculada' }, 0)
    stripe.oauth.deauthorize.mockRejectedValue(Object.assign(new Error('This application is not connected to account acct_1'), { code: 'invalid_client' }))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await desconectarStripe(5)).ok).toBe(true)
    expect(log).not.toHaveBeenCalled()
  })

  test('otro error de Stripe: registra y devuelve ok con aviso porque la fila ya se borró', async () => {
    ajustar({ cuenta_id: 'acct_1', origen: 'vinculada' }, 0)
    stripe.oauth.deauthorize.mockRejectedValue(new Error('boom'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await desconectarStripe(5)).toEqual({ ok: true, data: { aviso: MSG_AVISO } })
    expect(log).toHaveBeenCalled()
  })

  test('fallo del conteo: ok con aviso y sin revocar', async () => {
    usar([fakeQuery({ data: { cuenta_id: 'acct_1', origen: 'vinculada' } }), fakeQuery()])
    vi.mocked(createAdminClient).mockReturnValue(fakeSupabase({ stripe_cuentas: fakeQuery({ error: { message: 'x' } }) }) as never)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await desconectarStripe(5)).toEqual({ ok: true, data: { aviso: MSG_AVISO } })
    expect(stripe.oauth.deauthorize).not.toHaveBeenCalled()
  })

  test('creada: no toca Stripe', async () => {
    const { borrar } = ajustar({ cuenta_id: 'acct_1', origen: 'creada' })
    expect(await desconectarStripe(5)).toEqual({ ok: true, data: {} })
    expect(callsOf(borrar, 'delete')).toHaveLength(1)
    expect(stripe.oauth.deauthorize).not.toHaveBeenCalled()
    expect(clienteStripe).not.toHaveBeenCalled()
  })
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

describe('conectar cuenta existente y cuenta del administrador', () => {
  const usuarioAdmin = (roleName: string) =>
    ({ id: 'u1', email: 'a@b.c', userName: 'Ana', roleName, isActive: true, fraccionamientoId: 7 }) as never
  const conTenant = () =>
    vi.mocked(getTenantContext).mockResolvedValue({
      userId: 'u1', email: 'a@b.c', perfil: null, fraccionamiento: { id: 7, nombre: 'F' },
    } as never)
  const comoAdmin = () => {
    vi.mocked(getCurrentUser).mockResolvedValue(usuarioAdmin('administrador'))
    conTenant()
  }

  test('las acciones de consola rechazan a quien no es super admin estricto', async () => {
    vi.mocked(requireSuperAdminEstricto).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await conectarCuentaExistenteConsola(5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await generarInvitacionStripe(5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(iniciarOAuth).not.toHaveBeenCalled()
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  test('consola: inicia OAuth con origen consola', async () => {
    expect(await conectarCuentaExistenteConsola(5)).toEqual({ ok: true, data: { url: 'https://connect.stripe.com/oauth/authorize?x' } })
    expect(iniciarOAuth).toHaveBeenCalledWith(5, 'consola')
  })

  test('generarInvitacionStripe invalida la vigente y devuelve la URL con el token', async () => {
    const q = fakeQuery()
    vi.mocked(createAdminClient).mockReturnValue(fakeSupabase({ stripe_invitaciones: q }) as never)
    process.env.PUBLIC_SITE_URL = 'https://app.weadmi.mx/'
    const r = await generarInvitacionStripe(5)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.url).toBe('https://app.weadmi.mx/stripe/conectar/tok123')
    expect(new Date(r.data.expira).getTime()).toBeGreaterThan(Date.now() + 6.9 * 86400_000)
    expect(callsOf(q, 'update')[0].args[0]).toHaveProperty('usada_at')
    expect(callsOf(q, 'is')[0].args).toEqual(['usada_at', null])
    const ins = callsOf(q, 'insert')[0].args[0] as Record<string, unknown>
    expect(ins).toMatchObject({ fraccionamiento_id: 5, token_hash: 'hash_tok123', creada_por: 'sa' })
    expect(ins.expira_at).toBe(r.data.expira)
  })

  test('administrador con cuenta existente: conectarCuentaExistenteAdmin da MSG_YA_CONECTADO', async () => {
    comoAdmin()
    usar(fakeQuery({ data: { cuenta_id: 'acct_1' } }))
    expect(await conectarCuentaExistenteAdmin()).toEqual({ ok: false, error: MSG_YA_CONECTADO })
    expect(iniciarOAuth).not.toHaveBeenCalled()
  })

  test('sin variables de OAuth: el administrador recibe un mensaje claro y no se inicia OAuth', async () => {
    const { oauthConfigurado } = await import('./oauth')
    vi.mocked(oauthConfigurado).mockReturnValueOnce(false)
    comoAdmin()
    usar(fakeQuery({ data: null }))
    const r = await conectarCuentaExistenteAdmin()
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toMatch(/aún no está disponible/)
    expect(iniciarOAuth).not.toHaveBeenCalled()
  })

  test('administrador sin cuenta: OAuth con origen admin y su fraccionamiento del contexto', async () => {
    comoAdmin()
    usar(fakeQuery({ data: null }))
    expect((await conectarCuentaExistenteAdmin()).ok).toBe(true)
    expect(iniciarOAuth).toHaveBeenCalledWith(7, 'admin')
  })

  test('un tesorero no puede usar las acciones de administrador', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(usuarioAdmin('tesorero'))
    conTenant()
    expect(await conectarCuentaExistenteAdmin()).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await crearCuentaAdmin()).toEqual({ ok: false, error: MSG_NO_PERMISO })
  })

  test('crearCuentaAdmin rechaza una cuenta vinculada o una creada ya activa', async () => {
    comoAdmin()
    usar(fakeQuery({ data: { cuenta_id: 'acct_1', origen: 'vinculada', cobros_habilitados: false } }))
    expect(await crearCuentaAdmin()).toEqual({ ok: false, error: MSG_YA_CONECTADO })
    usar(fakeQuery({ data: { cuenta_id: 'acct_1', origen: 'creada', cobros_habilitados: true } }))
    expect(await crearCuentaAdmin()).toEqual({ ok: false, error: MSG_YA_CONECTADO })
    expect(stripe.accountLinks.create).not.toHaveBeenCalled()
  })

  test('crearCuentaAdmin con creada pendiente: solo enlace de alta, sin crear otra cuenta', async () => {
    comoAdmin()
    usar(fakeQuery({ data: { cuenta_id: 'acct_1', origen: 'creada', cobros_habilitados: false } }))
    process.env.PUBLIC_SITE_URL = 'https://app.weadmi.mx'
    expect(await crearCuentaAdmin()).toEqual({ ok: true, data: { url: 'https://connect.stripe.com/setup/x' } })
    expect(stripe.v2.core.accounts.create).not.toHaveBeenCalled()
    expect(createAdminClient).not.toHaveBeenCalled()
    expect(stripe.accountLinks.create).toHaveBeenCalledWith(expect.objectContaining({
      account: 'acct_1',
      return_url: 'https://app.weadmi.mx/configuracion?tab=reglas&stripe=retorno',
      refresh_url: 'https://app.weadmi.mx/configuracion?tab=reglas&stripe=refrescar',
    }))
  })

  test('crearCuentaAdmin sin fila: crea la cuenta e inserta con el cliente admin', async () => {
    comoAdmin()
    usar(fakeQuery({ data: null }))
    const ins = fakeQuery()
    vi.mocked(createAdminClient).mockReturnValue(fakeSupabase({ stripe_cuentas: ins }) as never)
    expect((await crearCuentaAdmin()).ok).toBe(true)
    expect(callsOf(ins, 'insert')[0].args[0]).toEqual({ fraccionamiento_id: 7, cuenta_id: 'acct_nuevo', origen: 'creada' })
    expect(revalidatePath).toHaveBeenCalledWith('/configuracion')
  })
})
