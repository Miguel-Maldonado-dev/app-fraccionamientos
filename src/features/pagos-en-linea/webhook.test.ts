import { revalidatePath } from 'next/cache'
import { recalcularPermisosTrasPago } from '@/features/pagos/permisos'
import { manejarWebhook, type DependenciasWebhook, type EventoStripe } from './webhook'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/pagos/permisos', () => ({ recalcularPermisosTrasPago: vi.fn() }))

type Llamada = { tabla: string; op: string; valores?: unknown; filtros: [string, unknown][] }

const INTENTO = { id: 7, fraccionamiento_id: 3, domicilio_id: 11, cuenta_id: 'acct_A', sesion_id: 'cs_1', estado: 'abierto' }

function adminFalso(opts: { intento?: unknown; rpc?: { data: unknown; error: unknown } } = {}) {
  const llamadas: Llamada[] = []
  const rpc = vi.fn(async () => opts.rpc ?? { data: { estado: 'pagado', pagos: [{ pago_id: 1, cuota_id: 5 }] }, error: null })
  const from = (tabla: string) => {
    const reg: Llamada = { tabla, op: '', filtros: [] }
    llamadas.push(reg)
    const q = {
      select: () => ((reg.op = 'select'), q),
      delete: () => ((reg.op = 'delete'), q),
      update: (v: unknown) => ((reg.op = 'update'), (reg.valores = v), q),
      eq: (c: string, v: unknown) => (reg.filtros.push([c, v]), q),
      maybeSingle: async () => ({ data: opts.intento === undefined ? INTENTO : opts.intento, error: null }),
      then: (res: (v: unknown) => void) => res({ error: null }),
    }
    return q
  }
  return { admin: { from, rpc } as never, llamadas, rpc }
}

function evento(type: string, object: Record<string, unknown>, account: string | null = 'acct_A'): EventoStripe {
  return { id: 'evt_1', type, account, data: { object } }
}

const completado = (extra: Record<string, unknown> = {}) =>
  evento('checkout.session.completed', {
    id: 'cs_1',
    payment_status: 'paid',
    payment_intent: 'pi_1',
    metadata: { intento_id: '7' },
    ...extra,
  })

function preparar(ev: EventoStripe | Error, admin = adminFalso()) {
  const tareas: (() => Promise<void>)[] = []
  const deps: DependenciasWebhook = {
    verificar: vi.fn(() => {
      if (ev instanceof Error) throw ev
      return ev
    }),
    admin: () => admin.admin,
    despues: (t) => void tareas.push(t),
    pagos: () => ({ retrieve: vi.fn(async () => ({ latest_charge: null })) }),
    esperar: async () => {},
    secreto: 'whsec_x',
  }
  const req = new Request('http://localhost/api/stripe/webhook', {
    method: 'POST',
    headers: { 'stripe-signature': 't=1,v1=abc' },
    body: '{"crudo":true}',
  })
  return { deps, req, tareas, ...admin }
}

beforeEach(() => vi.clearAllMocks())

describe('firma', () => {
  it('firma inválida → 400 y no toca nada', async () => {
    const p = preparar(new Error('No signatures found'))
    const res = await manejarWebhook(p.req, p.deps)
    expect(res.status).toBe(400)
    expect(p.llamadas).toHaveLength(0)
    expect(p.rpc).not.toHaveBeenCalled()
  })

  it('sin cabecera de firma → 400', async () => {
    const p = preparar(completado())
    const req = new Request('http://localhost/api/stripe/webhook', { method: 'POST', body: '{}' })
    expect((await manejarWebhook(req, p.deps)).status).toBe(400)
    expect(p.deps.verificar).not.toHaveBeenCalled()
  })

  it('verifica sobre el cuerpo crudo con el secreto', async () => {
    const p = preparar(evento('otro.evento', {}))
    await manejarWebhook(p.req, p.deps)
    expect(p.deps.verificar).toHaveBeenCalledWith('{"crudo":true}', 't=1,v1=abc', 'whsec_x')
  })

  it('evento no manejado → 200', async () => {
    const p = preparar(evento('invoice.paid', {}))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect(p.llamadas).toHaveLength(0)
  })
})

describe('checkout.session.completed', () => {
  it('pagado: llama la RPC y, tras la respuesta, recalcula permisos y revalida', async () => {
    const p = preparar(completado())
    const res = await manejarWebhook(p.req, p.deps)
    expect(res.status).toBe(200)
    expect(p.rpc).toHaveBeenCalledWith('registrar_pago_en_linea', { p_intento_id: 7, p_payment_intent: 'pi_1' })
    expect(recalcularPermisosTrasPago).not.toHaveBeenCalled()
    expect(p.tareas).toHaveLength(1)
    await p.tareas[0]()
    expect(recalcularPermisosTrasPago).toHaveBeenCalledWith(p.admin, 3)
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/11')
    expect(revalidatePath).toHaveBeenCalledWith('/pagos')
  })

  it('webhook duplicado: la RPC idempotente devuelve pagado de nuevo y sigue en 200 sin error', async () => {
    const admin = adminFalso({ rpc: { data: { estado: 'pagado', pagos: [] }, error: null } })
    const p = preparar(completado(), admin)
    const otra = p.req.clone()
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect((await manejarWebhook(otra, p.deps)).status).toBe(200)
    expect(p.rpc).toHaveBeenCalledTimes(2)
  })

  it('fallo de la RPC → 500 para que Stripe reintente (la RPC es todo o nada)', async () => {
    const p = preparar(completado(), adminFalso({ rpc: { data: null, error: { message: 'boom' } } }))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(500)
    expect(p.tareas).toHaveLength(0)
  })

  it('cuota pagada por otro medio: la RPC deja el intento en revisar y no se recalcula nada', async () => {
    const p = preparar(completado(), adminFalso({ rpc: { data: { estado: 'revisar', pagos: [], detalle: 'Cuota 5 ya pagada' }, error: null } }))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect(p.tareas).toHaveLength(0)
  })

  it('cuenta del evento distinta a la del intento → se ignora (200, sin RPC)', async () => {
    const p = preparar(evento('checkout.session.completed', { id: 'cs_1', payment_status: 'paid', payment_intent: 'pi_1', metadata: { intento_id: '7' } }, 'acct_OTRA'))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect(p.rpc).not.toHaveBeenCalled()
  })

  it('evento sin cuenta conectada → se ignora', async () => {
    const p = preparar(evento('checkout.session.completed', { id: 'cs_1', payment_status: 'paid', metadata: { intento_id: '7' } }, null))
    await manejarWebhook(p.req, p.deps)
    expect(p.rpc).not.toHaveBeenCalled()
  })

  it('sesión distinta a la del intento → se ignora', async () => {
    const p = preparar(completado({ id: 'cs_otra' }))
    await manejarWebhook(p.req, p.deps)
    expect(p.rpc).not.toHaveBeenCalled()
  })

  it('payment_status distinto de paid o intento inexistente → se ignora', async () => {
    const p = preparar(completado({ payment_status: 'unpaid' }))
    await manejarWebhook(p.req, p.deps)
    expect(p.rpc).not.toHaveBeenCalled()
    const q = preparar(completado(), adminFalso({ intento: null }))
    expect((await manejarWebhook(q.req, q.deps)).status).toBe(200)
    expect(q.rpc).not.toHaveBeenCalled()
  })

  it('payment_intent expandido como objeto', async () => {
    const p = preparar(completado({ payment_intent: { id: 'pi_obj' } }))
    await manejarWebhook(p.req, p.deps)
    expect(p.rpc).toHaveBeenCalledWith('registrar_pago_en_linea', { p_intento_id: 7, p_payment_intent: 'pi_obj' })
  })
})

describe('checkout.session.expired', () => {
  it('marca expirado solo si sigue abierto', async () => {
    const p = preparar(evento('checkout.session.expired', { id: 'cs_1', metadata: { intento_id: '7' } }))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    const upd = p.llamadas.find((l) => l.op === 'update')
    expect(upd).toMatchObject({ tabla: 'pagos_en_linea', valores: { estado: 'expirado' } })
    expect(upd?.filtros).toEqual([['id', 7], ['estado', 'abierto']])
  })

  it('de otra cuenta → no actualiza', async () => {
    const p = preparar(evento('checkout.session.expired', { id: 'cs_1', metadata: { intento_id: '7' } }, 'acct_X'))
    await manejarWebhook(p.req, p.deps)
    expect(p.llamadas.some((l) => l.op === 'update')).toBe(false)
  })
})

describe('account.updated', () => {
  it('actualiza cobros_habilitados de la cuenta', async () => {
    const p = preparar(evento('account.updated', { id: 'acct_A', charges_enabled: true }))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect(p.llamadas[0]).toMatchObject({ tabla: 'stripe_cuentas', op: 'update', valores: { cobros_habilitados: true }, filtros: [['cuenta_id', 'acct_A']] })
  })
})

describe('account.application.deauthorized', () => {
  it('borra solo las filas vinculadas de la cuenta', async () => {
    const p = preparar(evento('account.application.deauthorized', {}, 'acct_X'))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect(p.llamadas[0]).toMatchObject({
      tabla: 'stripe_cuentas',
      op: 'delete',
      filtros: [['cuenta_id', 'acct_X'], ['origen', 'vinculada']],
    })
  })

  it('sin account no toca la base', async () => {
    const p = preparar(evento('account.application.deauthorized', {}, null))
    expect((await manejarWebhook(p.req, p.deps)).status).toBe(200)
    expect(p.llamadas).toHaveLength(0)
  })
})
