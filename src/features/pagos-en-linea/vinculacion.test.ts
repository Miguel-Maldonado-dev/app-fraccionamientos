import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }))

import { firmarEstado, hashToken } from './oauth'
import { destinoRedireccion, procesarRegreso, type DependenciasVinculacion } from './vinculacion'

type Fila = Record<string, unknown>
type Escenario = {
  cuentas: Fila[]
  invitacionVigente?: boolean
  noncesUsados?: Set<string>
  rpcError?: { code?: string; message: string } | null
  trasRpc?: () => void
}

/** Cliente Supabase falso: registra operaciones y simula los casos de la spec. */
function fakeDb(s: Escenario) {
  const log: { op: string; tabla: string; datos?: unknown; filtros: [string, string, unknown][] }[] = []
  const usados = s.noncesUsados ?? new Set<string>()
  const from = (tabla: string) => {
    const reg = { op: 'select', tabla, datos: undefined as unknown, filtros: [] as [string, string, unknown][] }
    log.push(reg)
    const filtrar = () =>
      s.cuentas.filter((f) => reg.filtros.every(([t, c, v]) => (t === 'eq' ? f[c] === v : true)))
    const resolver = () => {
      if (tabla === 'stripe_invitaciones' && reg.op === 'update')
        return { data: s.invitacionVigente ? [{ id: 1 }] : [], error: null }
      if (tabla === 'stripe_invitaciones' && reg.op === 'insert') {
        const h = (reg.datos as Fila).token_hash as string
        if (usados.has(h)) return { data: null, error: { code: '23505', message: 'dup' } }
        usados.add(h)
        return { data: null, error: null }
      }
      const filas = filtrar()
      return { data: filas, count: filas.length, error: null }
    }
    const q: Record<string, unknown> = {
      select: () => q,
      update: (d: unknown) => ((reg.op = 'update'), (reg.datos = d), q),
      insert: (d: unknown) => ((reg.op = 'insert'), (reg.datos = d), Promise.resolve(resolver())),
      eq: (c: string, v: unknown) => (reg.filtros.push(['eq', c, v]), q),
      is: (c: string, v: unknown) => (reg.filtros.push(['is', c, v]), q),
      gt: (c: string, v: unknown) => (reg.filtros.push(['gt', c, v]), q),
      limit: () => q,
      maybeSingle: () => Promise.resolve({ data: filtrar()[0] ?? null, error: null }),
      then: (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(resolver()).then(ok, ko),
    }
    return q
  }
  const rpc = vi.fn(async () => {
    s.trasRpc?.()
    return { data: null, error: s.rpcError ?? null }
  })
  return { cliente: { from, rpc }, log, rpc }
}

function deps(s: Escenario, cuenta = { country: 'MX', default_currency: 'mxn', charges_enabled: true }) {
  const db = fakeDb(s)
  const d = {
    admin: () => db.cliente as unknown as ReturnType<DependenciasVinculacion['admin']>,
    canjear: vi.fn(async () => 'acct_1'),
    leerCuenta: vi.fn(async () => cuenta),
    revocar: vi.fn(async () => {}),
  }
  return { d, db }
}

beforeEach(() => {
  vi.stubEnv('STRIPE_CONNECT_CLIENT_ID', 'ca_test')
  vi.stubEnv('STRIPE_OAUTH_STATE_SECRET', 'secreto')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

const stConsola = () => firmarEstado({ fid: 7, origen: 'consola', nonce: 'n1' })
const stInv = () => firmarEstado({ fid: 7, origen: 'invitacion', nonce: 'n2', invitacionId: 1 })

describe('procesarRegreso', () => {
  it('cancelado sin canje', async () => {
    const { d } = deps({ cuentas: [] })
    const r = await procesarRegreso({ error: 'access_denied', state: stConsola() }, d)
    expect(r).toEqual({ destino: 'consola', fid: 7, codigo: 'cancelado', ok: false })
    expect(d.canjear).not.toHaveBeenCalled()
  })
  it('state inválido o nonce distinto: invalido sin canje', async () => {
    const { d } = deps({ cuentas: [] })
    expect((await procesarRegreso({ code: 'c', state: 'x.y', cookieNonce: 'n1' }, d)).codigo).toBe('invalido')
    expect((await procesarRegreso({ code: 'c', state: stConsola(), cookieNonce: 'otro' }, d)).codigo).toBe('invalido')
    expect((await procesarRegreso({ code: 'c', state: stConsola() }, d)).codigo).toBe('invalido')
    expect(d.canjear).not.toHaveBeenCalled()
  })
  it('invitación no vigente: invalido sin canje', async () => {
    const { d, db } = deps({ cuentas: [], invitacionVigente: false })
    const r = await procesarRegreso({ code: 'c', state: stInv() }, d)
    expect(r.codigo).toBe('invalido')
    expect(d.canjear).not.toHaveBeenCalled()
    const upd = db.log.find((l) => l.op === 'update')!
    expect(upd.filtros).toEqual(
      expect.arrayContaining([['eq', 'id', 1], ['eq', 'fraccionamiento_id', 7], ['is', 'usada_at', null]]),
    )
  })
  it('nonce repetido: segunda llamada invalido sin canje', async () => {
    const { d } = deps({ cuentas: [], noncesUsados: new Set() })
    expect((await procesarRegreso({ code: 'c', state: stConsola(), cookieNonce: 'n1' }, d)).codigo).toBe('conectada')
    d.canjear.mockClear()
    const r = await procesarRegreso({ code: 'c', state: stConsola(), cookieNonce: 'n1' }, d)
    expect(r.codigo).toBe('invalido')
    expect(d.canjear).not.toHaveBeenCalled()
  })
  it('ya tiene fila: ya_conectado sin canje', async () => {
    const { d } = deps({ cuentas: [{ fraccionamiento_id: 7, cuenta_id: 'acct_x', origen: 'creada' }], invitacionVigente: true })
    const r = await procesarRegreso({ code: 'c', state: stInv() }, d)
    expect(r.codigo).toBe('ya_conectado')
    expect(d.canjear).not.toHaveBeenCalled()
  })
  it('no MX: revoca si no está vinculada en otro lado, sin insertar', async () => {
    const { d, db } = deps({ cuentas: [], invitacionVigente: true }, { country: 'US', default_currency: 'usd', charges_enabled: true })
    const r = await procesarRegreso({ code: 'c', state: stInv() }, d)
    expect(r).toMatchObject({ codigo: 'no_mx', ok: false })
    expect(d.revocar).toHaveBeenCalledWith('acct_1')
    expect(db.rpc).not.toHaveBeenCalled()
  })
  it('no MX: no revoca si otra fila vinculada usa la cuenta', async () => {
    const { d } = deps(
      { cuentas: [{ fraccionamiento_id: 9, cuenta_id: 'acct_1', origen: 'vinculada' }], invitacionVigente: true },
      { country: 'MX', default_currency: 'usd', charges_enabled: true },
    )
    const r = await procesarRegreso({ code: 'c', state: stInv() }, d)
    expect(r.codigo).toBe('no_mx')
    expect(d.revocar).not.toHaveBeenCalled()
  })
  it('cuenta creada en otro fraccionamiento: creada_otro sin revocar', async () => {
    const { d, db } = deps({ cuentas: [{ fraccionamiento_id: 9, cuenta_id: 'acct_1', origen: 'creada' }], invitacionVigente: true })
    const r = await procesarRegreso({ code: 'c', state: stInv() }, d)
    expect(r.codigo).toBe('creada_otro')
    expect(d.revocar).not.toHaveBeenCalled()
    expect(db.rpc).not.toHaveBeenCalled()
  })
  it('23505 con cuenta creada en otro fraccionamiento tras la carrera: creada_otro sin revocar', async () => {
    const cuentas: Fila[] = []
    const { d } = deps({
      cuentas,
      invitacionVigente: true,
      rpcError: { code: '23505', message: 'x' },
      trasRpc: () => cuentas.push({ fraccionamiento_id: 9, cuenta_id: 'acct_1', origen: 'creada' }),
    })
    expect((await procesarRegreso({ code: 'c', state: stInv() }, d)).codigo).toBe('creada_otro')
    expect(d.revocar).not.toHaveBeenCalled()
  })
  it('23505 porque el fraccionamiento ya tiene fila: ya_conectado y revoca si nadie más usa la cuenta', async () => {
    const cuentas: Fila[] = []
    const { d } = deps({
      cuentas,
      invitacionVigente: true,
      rpcError: { code: '23505', message: 'x' },
      trasRpc: () => cuentas.push({ fraccionamiento_id: 7, cuenta_id: 'acct_otra', origen: 'vinculada' }),
    })
    expect((await procesarRegreso({ code: 'c', state: stInv() }, d)).codigo).toBe('ya_conectado')
    expect(d.revocar).toHaveBeenCalledWith('acct_1')
  })
  it('23505 sin causa identificable: invalido y revoca', async () => {
    const { d } = deps({ cuentas: [], invitacionVigente: true, rpcError: { code: '23505', message: 'x' } })
    expect((await procesarRegreso({ code: 'c', state: stInv() }, d)).codigo).toBe('invalido')
    expect(d.revocar).toHaveBeenCalledWith('acct_1')
  })
  it('error inesperado de Stripe en canje: invalido', async () => {
    const { d } = deps({ cuentas: [] })
    d.canjear.mockRejectedValueOnce(new Error('boom'))
    expect((await procesarRegreso({ code: 'c', state: stConsola(), cookieNonce: 'n1' }, d)).codigo).toBe('invalido')
  })
  it('éxito: inserta vinculada y devuelve conectada', async () => {
    const { d, db } = deps({ cuentas: [] }, { country: 'MX', default_currency: 'mxn', charges_enabled: false })
    const r = await procesarRegreso({ code: 'c', state: stConsola(), cookieNonce: 'n1' }, d)
    expect(r).toEqual({ destino: 'consola', fid: 7, codigo: 'conectada', ok: true })
    expect(d.canjear).toHaveBeenCalledWith('c')
    expect(db.rpc).toHaveBeenCalledWith('vincular_cuenta_stripe_admin', { p_fraccionamiento_id: 7, p_cuenta_id: 'acct_1', p_cobros: false })
    const ins = db.log.find((l) => l.op === 'insert')!
    expect(ins.datos).toMatchObject({ fraccionamiento_id: 7, token_hash: hashToken('nonce:n1') })
  })
})

describe('destinoRedireccion', () => {
  it('por origen', () => {
    expect(destinoRedireccion({ destino: 'consola', fid: 7, codigo: 'conectada', ok: true })).toBe(
      '/admin/fraccionamientos/7?tab=cobro&stripe=oauth&ok=1&msg=conectada',
    )
    expect(destinoRedireccion({ destino: 'admin', fid: 7, codigo: 'no_mx', ok: false })).toBe(
      '/configuracion?tab=reglas&stripe=oauth&ok=0&msg=no_mx',
    )
    expect(destinoRedireccion({ destino: 'invitacion', fid: 7, codigo: 'invalido', ok: false })).toBe(
      '/stripe/conectar/resultado?stripe=oauth&ok=0&msg=invalido',
    )
  })
})

describe('ronda 1: casos adicionales', () => {
  it('admin() lanza: regresoSeguro devuelve invalido con destino del state', async () => {
    const { regresoSeguro } = await import('./vinculacion')
    const { d } = deps({ cuentas: [] })
    d.admin = () => {
      throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY')
    }
    const r = await regresoSeguro({ code: 'c', state: stConsola(), cookieNonce: 'n1' }, d)
    expect(r).toEqual({ destino: 'consola', fid: 7, codigo: 'invalido', ok: false })
  })
  it('resultadoFallido sin state: destino null y página de resultado', async () => {
    const { resultadoFallido } = await import('./vinculacion')
    const r = resultadoFallido(undefined)
    expect(destinoRedireccion(r)).toBe('/stripe/conectar/resultado?stripe=oauth&ok=0&msg=invalido')
  })
  it('leerCuenta lanza: invalido y revoca', async () => {
    const { d } = deps({ cuentas: [], invitacionVigente: true })
    d.leerCuenta.mockRejectedValueOnce(new Error('x'))
    expect((await procesarRegreso({ code: 'c', state: stInv() }, d)).codigo).toBe('invalido')
    expect(d.revocar).toHaveBeenCalledWith('acct_1')
  })
  it('RPC con MSG_YA_CONECTADO: ya_conectado y revoca', async () => {
    const { d } = deps({
      cuentas: [],
      invitacionVigente: true,
      rpcError: { code: 'P0001', message: 'Este fraccionamiento ya tiene una cuenta de Stripe conectada.' },
    })
    expect((await procesarRegreso({ code: 'c', state: stInv() }, d)).codigo).toBe('ya_conectado')
    expect(d.revocar).toHaveBeenCalledWith('acct_1')
  })
})
