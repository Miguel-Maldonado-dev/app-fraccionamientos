import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/pagos/permisos', () => ({ recalcularPermisosTrasPago: vi.fn() }))
vi.mock('@/lib/app-auth', () => ({ jsonError: (status: number, error: string) => Response.json({ error }, { status }) }))

import { ajustarComisionesPendientes, conciliarIntentos, type SesionesStripe } from './servicio'

type SesionesFalsas = SesionesStripe & { retrieve: ReturnType<typeof vi.fn> }

const intento = (id: number, sesion_id: string | null = `cs_${id}`) => ({
  id,
  sesion_id,
  cuenta_id: 'acct_1',
  fraccionamiento_id: 1,
  domicilio_id: 10,
  cuotas: [{ cuota_id: 100 + id, importe: 500, recargo: 0, descuento: 0 }],
  importe: 500,
  comision: 0,
  total: 500,
})

function adminFalso() {
  const rpc = vi.fn().mockResolvedValue({ data: { estado: 'pagado', pagos: [] }, error: null })
  const updates: { valores: unknown; filtros: [string, unknown][] }[] = []
  const from = vi.fn(() => ({
    update: (valores: unknown) => {
      const filtros: [string, unknown][] = []
      updates.push({ valores, filtros })
      const q = {
        eq: (c: string, v: unknown) => {
          filtros.push([c, v])
          return filtros.length >= 2 ? Promise.resolve({ error: null }) : q
        },
      }
      return q
    },
  }))
  return { admin: { rpc, from } as never, rpc, updates }
}

const pagosSinFee = { retrieve: vi.fn(async () => ({ latest_charge: null })) }

const sesiones = (porId: Record<string, object | Error>) => {
  const retrieve = vi.fn(async (id: string) => {
    const r = porId[id]
    if (r instanceof Error) throw r
    return { id, url: null, expires_at: 0, ...r }
  })
  return { retrieve, create: vi.fn(), expire: vi.fn() } as never as SesionesFalsas
}

describe('conciliarIntentos', () => {
  beforeEach(() => vi.clearAllMocks())

  it('registra con la RPC los intentos ya cobrados en Stripe', async () => {
    const { admin, rpc } = adminFalso()
    const s = sesiones({ cs_1: { status: 'complete', payment_status: 'paid', payment_intent: 'pi_1' } })
    const despues = vi.fn()
    await conciliarIntentos(admin, [intento(1)], { stripe: () => s, pagos: () => pagosSinFee, despues })
    expect(s.retrieve).toHaveBeenCalledWith('cs_1', {}, { stripeAccount: 'acct_1' })
    expect(rpc).toHaveBeenCalledWith('registrar_pago_en_linea', { p_intento_id: 1, p_payment_intent: 'pi_1' })
    expect(despues).toHaveBeenCalledTimes(1)
  })

  it('marca expirados los intentos cuya sesión venció y no registra nada', async () => {
    const { admin, rpc, updates } = adminFalso()
    const s = sesiones({ cs_2: { status: 'expired', payment_status: 'unpaid' } })
    await conciliarIntentos(admin, [intento(2)], { stripe: () => s, pagos: () => pagosSinFee, despues: vi.fn() })
    expect(rpc).not.toHaveBeenCalled()
    expect(updates[0]).toMatchObject({ valores: { estado: 'expirado' }, filtros: [['id', 2], ['estado', 'abierto']] })
  })

  it('deja igual los abiertos sin pagar y sigue si Stripe falla en uno', async () => {
    const { admin, rpc, updates } = adminFalso()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = sesiones({
      cs_3: new Error('red'),
      cs_4: { status: 'open', payment_status: 'unpaid' },
      cs_5: { status: 'complete', payment_status: 'paid', payment_intent: { id: 'pi_5' } },
    })
    await conciliarIntentos(admin, [intento(3), intento(4), intento(5), intento(6, null)], { stripe: () => s, pagos: () => pagosSinFee, despues: vi.fn() })
    expect(s.retrieve).toHaveBeenCalledTimes(3)
    expect(updates).toHaveLength(0)
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc).toHaveBeenCalledWith('registrar_pago_en_linea', { p_intento_id: 5, p_payment_intent: 'pi_5' })
  })
})

describe('ajustarComisionesPendientes', () => {
  beforeEach(() => vi.clearAllMocks())

  it('obtiene la comisión real y la ajusta; los errores van al log y sigue', async () => {
    const rpc = vi.fn(async (_n: string, a: { p_intento_id: number }) =>
      a.p_intento_id === 2 ? { data: null, error: { message: 'boom' } } : { data: { ajustado: true }, error: null },
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    const retrieve = vi.fn(async (pi: string) => {
      if (pi === 'pi_3') throw new Error('red')
      return { latest_charge: { balance_transaction: { fee: pi === 'pi_1' ? 2137 : 1000 } } }
    })
    await ajustarComisionesPendientes(
      { rpc } as never,
      [
        { id: 1, cuenta_id: 'acct_1', payment_intent_id: 'pi_1' },
        { id: 2, cuenta_id: 'acct_1', payment_intent_id: 'pi_2' },
        { id: 3, cuenta_id: 'acct_1', payment_intent_id: 'pi_3' },
        { id: 4, cuenta_id: 'acct_1', payment_intent_id: null },
      ],
      { pagos: () => ({ retrieve }) as never },
    )
    expect(retrieve).toHaveBeenCalledWith('pi_1', { expand: ['latest_charge.balance_transaction'] }, { stripeAccount: 'acct_1' })
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(rpc).toHaveBeenCalledWith('ajustar_comision_stripe', { p_intento_id: 1, p_comision_stripe: 21.37 })
    expect(rpc).toHaveBeenCalledWith('ajustar_comision_stripe', { p_intento_id: 2, p_comision_stripe: 10 })
    expect(console.error).toHaveBeenCalled()
  })
})
