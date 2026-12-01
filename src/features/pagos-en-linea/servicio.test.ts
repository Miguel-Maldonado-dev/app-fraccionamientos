// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase, type FakeQuery } from '@/test/fake-query'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/env', () => ({ SUPABASE_URL: 'http://sb', SUPABASE_KEY: 'anon' }))

import { crearSesionPago, MSG_EN_PROCESO, MSG_MINIMO, opcionesPago } from './servicio'

const CUOTA = (id: number, importe = 500, extra = {}) => ({
  id, concepto: 'Mantenimiento', periodo: 'Nov 2026', importe_cuota: importe,
  monto_recargo: 50, monto_descuento: 0, estatus: 'Pendiente', estatus_calculado: 'Pendiente', ...extra,
})
const CUENTA = { cuenta_id: 'acct_1', cobros_habilitados: true, comision_a_cargo: 'fraccionamiento' }

let stripe: { create: ReturnType<typeof vi.fn>; retrieve: ReturnType<typeof vi.fn>; expire: ReturnType<typeof vi.fn> }
let pagos: FakeQuery[]

function clientes({
  ajeno = false,
  cuenta = CUENTA as unknown,
  cuotas = [CUOTA(1), CUOTA(2)] as unknown[],
  abiertos = [] as unknown[],
  extraUpdate = false,
  errInsert = null as unknown,
} = {}) {
  const rpc = vi.fn().mockResolvedValue(ajeno ? { data: null, error: { code: '42501', message: 'x' } } : { data: {}, error: null })
  pagos = [fakeQuery({ data: abiertos }), ...(extraUpdate ? [fakeQuery({})] : []), fakeQuery(errInsert ? { error: errInsert } : { data: { id: 77 } }), fakeQuery({})]
  const admin = fakeSupabase({
    domicilios: fakeQuery({ data: { fraccionamiento_id: 9 } }),
    stripe_cuentas: fakeQuery({ data: cuenta }),
    ajustes_plataforma: fakeQuery({ data: { stripe_pct: 0.036, stripe_fijo: 3 } }),
    cuotas_info: fakeQuery({ data: cuotas }),
    pagos_en_linea: pagos,
  })
  return [{ rpc } as never, admin as never] as const
}

const req = (body: unknown) => new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) })
const sesion = (cuotas: unknown, c = clientes()) =>
  crearSesionPago(c[0], c[1], () => stripe as never, 'u1', 5, req({ cuota_ids: cuotas }))
const json = async (r: Response) => ({ status: r.status, body: await r.json() })
const EXP = Math.floor(Date.now() / 1000) + 2100

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('PUBLIC_SITE_URL', 'https://weadmi.com')
  stripe = {
    create: vi.fn().mockResolvedValue({ id: 'cs_1', url: 'https://checkout/1', status: 'open', expires_at: EXP }),
    retrieve: vi.fn(),
    expire: vi.fn().mockResolvedValue({ id: 'cs_0', url: null, status: 'expired', expires_at: 1 }),
  }
})

describe('opciones', () => {
  it('lista cuotas y tarifa', async () => {
    const c = clientes({ abiertos: [{ id: 1, cuotas: [{ cuota_id: 2, importe: 500 }], sesion_id: 'cs', cuenta_id: 'acct_1' }] })
    const r = await json(await opcionesPago(c[0], c[1], 5))
    expect(r.body).toEqual({
      disponible: true, comision_a_cargo: 'fraccionamiento', tarifa: { pct: 0.036, fijo: 3 },
      cuotas: [
        { id: 1, concepto: 'Mantenimiento', periodo: 'Nov 2026', importe: 500, vencida: false, en_proceso: false },
        { id: 2, concepto: 'Mantenimiento', periodo: 'Nov 2026', importe: 500, vencida: false, en_proceso: true },
      ],
    })
  })
  it('ajeno → 404; sin cuenta → no disponible', async () => {
    expect((await opcionesPago(...clientes({ ajeno: true }), 5)).status).toBe(404)
    expect((await json(await opcionesPago(...clientes({ cuenta: null }), 5))).body.disponible).toBe(false)
  })
})

describe('sesion', () => {
  it('ajeno → 404', async () => {
    expect((await sesion([1], clientes({ ajeno: true }))).status).toBe(404)
  })
  it('0 o 25 cuotas → 400', async () => {
    expect((await sesion([])).status).toBe(400)
    expect((await sesion(Array.from({ length: 25 }, (_, i) => i + 1))).status).toBe(400)
  })
  it('cuotas ajenas, pagadas o canceladas (no salen de la consulta filtrada) → 422', async () => {
    const c = clientes({ cuotas: [CUOTA(1)] })
    expect((await sesion([1, 99], c)).status).toBe(422)
    const ci = (c[1] as unknown as { from: (t: string) => FakeQuery }).from('cuotas_info')
    expect(callsOf(ci, 'eq')[0].args).toEqual(['domicilio_id', 5])
    expect(callsOf(ci, 'in').map((x) => x.args)).toEqual([['estatus', ['Pendiente', 'Vencido']], ['id', [1, 99]]])
  })
  it('sin cuenta o sin cobros habilitados → 409', async () => {
    expect((await sesion([1], clientes({ cuenta: null }))).status).toBe(409)
    expect((await sesion([1], clientes({ cuenta: { ...CUENTA, cobros_habilitados: false } }))).status).toBe(409)
    expect(stripe.create).not.toHaveBeenCalled()
  })
  it('la dirección de regreso de la app va en las URL de éxito y cancelado; una inválida se ignora', async () => {
    const c = clientes()
    await crearSesionPago(c[0], c[1], () => stripe as never, 'u1', 5, req({ cuota_ids: [1, 2], retorno: 'exp://192.168.1.220:8081/--/pagos' }))
    expect(stripe.create.mock.calls[0][0]).toMatchObject({
      success_url: 'https://weadmi.com/pago/exito?app=exp%3A%2F%2F192.168.1.220%3A8081%2F--%2Fpagos',
      cancel_url: 'https://weadmi.com/pago/cancelado?app=exp%3A%2F%2F192.168.1.220%3A8081%2F--%2Fpagos',
    })
    vi.clearAllMocks()
    const d = clientes()
    await crearSesionPago(d[0], d[1], () => stripe as never, 'u1', 5, req({ cuota_ids: [1, 2], retorno: 'https://malo.com' }))
    expect(stripe.create.mock.calls[0][0]).toMatchObject({ success_url: 'https://weadmi.com/pago/exito' })
  })
  it('crea intento y sesión con los parámetros de Stripe', async () => {
    const r = await json(await sesion([1, 2]))
    expect(r).toEqual({ status: 200, body: { url: 'https://checkout/1', expira: new Date(EXP * 1000).toISOString(), importe: 1000, comision: 0, total: 1000 } })
    expect(callsOf(pagos[1], 'insert')[0].args[0]).toMatchObject({
      fraccionamiento_id: 9, domicilio_id: 5, user_id: 'u1', importe: 1000, comision: 0, total: 1000,
      cuenta_id: 'acct_1', tarifa_pct: 0.036, tarifa_fijo: 3,
      cuotas: [{ cuota_id: 1, importe: 500, recargo: 50, descuento: 0 }, { cuota_id: 2, importe: 500, recargo: 50, descuento: 0 }],
    })
    const [params, opts] = stripe.create.mock.calls[0]
    expect(opts).toEqual({ stripeAccount: 'acct_1', idempotencyKey: 'pago-en-linea-77' })
    expect(params).toMatchObject({
      mode: 'payment', allowed_payment_method_types: ['card'], client_reference_id: '77', metadata: { intento_id: '77' },
      success_url: 'https://weadmi.com/pago/exito', cancel_url: 'https://weadmi.com/pago/cancelado',
    })
    const ahora = Date.now() / 1000
    expect(params.expires_at).toBeGreaterThan(ahora + 34 * 60)
    expect(params.expires_at).toBeLessThanOrEqual(ahora + 35 * 60 + 1)
    expect(params.line_items).toHaveLength(2)
    expect(params.line_items[0]).toEqual({ quantity: 1, price_data: { currency: 'mxn', unit_amount: 50000, product_data: { name: 'Mantenimiento Nov 2026' } } })
    expect(callsOf(pagos[2], 'update')[0].args[0]).toEqual({ sesion_id: 'cs_1' })
  })
  it('comisión del residente: línea extra y comisión > 0', async () => {
    await sesion([1], clientes({ cuotas: [CUOTA(1)], cuenta: { ...CUENTA, comision_a_cargo: 'residente' } }))
    const items = stripe.create.mock.calls[0][0].line_items
    expect(items[1].price_data).toMatchObject({ unit_amount: 2543, product_data: { name: 'Comisión por pago en línea' } })
    expect(callsOf(pagos[1], 'insert')[0].args[0]).toMatchObject({ importe: 500, comision: 25.43, total: 525.43 })
  })
  it('intento abierto con las mismas cuotas → misma URL', async () => {
    stripe.retrieve.mockResolvedValue({ id: 'cs_0', url: 'https://checkout/0', status: 'open', expires_at: EXP })
    const c = clientes({ abiertos: [{ id: 3, cuotas: [{ cuota_id: 2 }, { cuota_id: 1 }], sesion_id: 'cs_0', cuenta_id: 'acct_1', importe: '1000.00', comision: '0.00', total: '1000.00' }] })
    expect((await json(await sesion([1, 2], c))).body).toMatchObject({ url: 'https://checkout/0', importe: 1000, comision: 0, total: 1000 })
    expect(stripe.retrieve).toHaveBeenCalledWith('cs_0', {}, { stripeAccount: 'acct_1' })
    expect(stripe.create).not.toHaveBeenCalled()
  })
  it('intento abierto con otras cuotas → 409', async () => {
    stripe.retrieve.mockResolvedValue({ id: 'cs_0', url: 'u', status: 'open', expires_at: EXP })
    const c = clientes({ abiertos: [{ id: 3, cuotas: [{ cuota_id: 1 }], sesion_id: 'cs_0', cuenta_id: 'acct_1' }] })
    expect(await json(await sesion([1, 2], c))).toEqual({ status: 409, body: { error: MSG_EN_PROCESO } })
  })
  it('intento vencido en Stripe se marca expirado y se crea otro', async () => {
    stripe.retrieve.mockResolvedValue({ id: 'cs_0', url: null, status: 'expired', expires_at: 1 })
    const c = clientes({ extraUpdate: true, cuotas: [CUOTA(1)], abiertos: [{ id: 3, cuotas: [{ cuota_id: 1 }], sesion_id: 'cs_0', cuenta_id: 'acct_1' }] })
    expect((await sesion([1], c)).status).toBe(200)
    expect(callsOf(pagos[1], 'update')[0].args[0]).toEqual({ estado: 'expirado' })
  })
  it('sesión con las mismas cuotas que vence en menos de 60 s: se expira en Stripe y se crea otra', async () => {
    stripe.retrieve.mockResolvedValue({ id: 'cs_0', url: 'https://checkout/0', status: 'open', expires_at: Math.floor(Date.now() / 1000) + 30 })
    const c = clientes({ extraUpdate: true, cuotas: [CUOTA(1)], abiertos: [{ id: 3, cuotas: [{ cuota_id: 1 }], sesion_id: 'cs_0', cuenta_id: 'acct_1' }] })
    const r = await json(await sesion([1], c))
    expect(r.status).toBe(200)
    expect(r.body.url).toBe('https://checkout/1')
    expect(stripe.expire).toHaveBeenCalledWith('cs_0', {}, { stripeAccount: 'acct_1' })
    expect(callsOf(pagos[1], 'update')[0].args[0]).toMatchObject({ estado: 'expirado' })
    expect(stripe.create).toHaveBeenCalled()
  })
  it('importe con 3 decimales (105.125): jsonb y líneas en centavos, la suma cuadra con el intento', async () => {
    await sesion([1, 2], clientes({ cuotas: [CUOTA(1, 105.125, { monto_recargo: 5.125, monto_descuento: 0.005 }), CUOTA(2, 200)] }))
    const fila = callsOf(pagos[1], 'insert')[0].args[0] as { cuotas: { importe: number }[]; importe: number }
    expect(fila.cuotas[0]).toEqual({ cuota_id: 1, importe: 105.13, recargo: 5.13, descuento: 0.01 })
    const suma = fila.cuotas.reduce((s: number, c: { importe: number }) => s + Math.round(c.importe * 100), 0)
    expect(suma / 100).toBe(fila.importe)
    expect(fila.importe).toBe(305.13)
    const items = stripe.create.mock.calls[0][0].line_items
    expect(items[0].price_data.unit_amount).toBe(10513)
  })
  it('importe ≤ 0 o total menor a $10 → 422 con el mínimo', async () => {
    expect(await json(await sesion([1], clientes({ cuotas: [CUOTA(1, 0)] })))).toEqual({ status: 422, body: { error: MSG_MINIMO } })
    expect(await json(await sesion([1], clientes({ cuotas: [CUOTA(1, 9.99)] })))).toEqual({ status: 422, body: { error: MSG_MINIMO } })
    expect(stripe.create).not.toHaveBeenCalled()
    expect((await sesion([1], clientes({ cuotas: [CUOTA(1, 10)] }))).status).toBe(200)
  })
  it('falla de Stripe → 502 e intento expirado', async () => {
    stripe.create.mockRejectedValue(new Error('x'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect((await sesion([1], clientes({ cuotas: [CUOTA(1)] }))).status).toBe(502)
  })
  it('trigger P0010 (intento_abierto) → 409', async () => {
    const c = clientes({ cuotas: [CUOTA(1)], errInsert: { code: 'P0010', message: 'intento_abierto' } })
    expect(await json(await sesion([1], c))).toEqual({ status: 409, body: { error: MSG_EN_PROCESO } })
    expect(stripe.create).not.toHaveBeenCalled()
  })
})
