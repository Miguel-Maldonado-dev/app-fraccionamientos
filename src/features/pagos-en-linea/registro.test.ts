import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/pagos/permisos', () => ({ recalcularPermisosTrasPago: vi.fn() }))

import { registrarIntentoPagado, type PaymentIntentsStripe } from './registro'

const INTENTO = { id: 7, fraccionamiento_id: 3, domicilio_id: 11, cuenta_id: 'acct_A' }

function adminFalso() {
  const rpc = vi.fn(async () => ({ data: { estado: 'pagado', pagos: [{ pago_id: 1, cuota_id: 5 }] }, error: null }))
  return { admin: { rpc } as never, rpc }
}

const pagos = (r: object | Error) => {
  const retrieve = vi.fn(async () => {
    if (r instanceof Error) throw r
    return r
  })
  return { retrieve } as PaymentIntentsStripe & { retrieve: typeof retrieve }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('registrarIntentoPagado: comisión real de Stripe', () => {
  it('lee balance_transaction.fee en la cuenta conectada y la pasa en pesos', async () => {
    const { admin, rpc } = adminFalso()
    const p = pagos({ latest_charge: { id: 'ch_1', balance_transaction: { fee: 2137 } } })
    const despues = vi.fn()
    const r = await registrarIntentoPagado(admin, INTENTO, 'pi_1', { pagos: () => p, despues })
    expect(p.retrieve).toHaveBeenCalledWith(
      'pi_1',
      { expand: ['latest_charge.balance_transaction'] },
      { stripeAccount: 'acct_A' },
    )
    expect(rpc).toHaveBeenCalledWith('registrar_pago_en_linea', {
      p_intento_id: 7,
      p_payment_intent: 'pi_1',
      p_comision_stripe: 21.37,
    })
    expect(r.estado).toBe('pagado')
    expect(despues).toHaveBeenCalledTimes(1)
  })

  it('sin balance_transaction → sin comisión real (la RPC estima) y se registra', async () => {
    const { admin, rpc } = adminFalso()
    const p = pagos({ latest_charge: { id: 'ch_1', balance_transaction: null } })
    await registrarIntentoPagado(admin, INTENTO, 'pi_1', { pagos: () => p, despues: vi.fn() })
    expect(rpc).toHaveBeenCalledWith('registrar_pago_en_linea', { p_intento_id: 7, p_payment_intent: 'pi_1' })
    expect(console.error).toHaveBeenCalled()
  })

  it('error de Stripe → se registra el pago igual y el error va al log', async () => {
    const { admin, rpc } = adminFalso()
    const p = pagos(new Error('red'))
    const r = await registrarIntentoPagado(admin, INTENTO, 'pi_1', { pagos: () => p, despues: vi.fn() })
    expect(rpc).toHaveBeenCalledWith('registrar_pago_en_linea', { p_intento_id: 7, p_payment_intent: 'pi_1' })
    expect(r.estado).toBe('pagado')
    expect(console.error).toHaveBeenCalled()
  })
})

describe('registrarIntentoPagado: ajuste posterior de la comisión', () => {
  const sinFee = { latest_charge: { id: 'ch_1', balance_transaction: null } }
  const conFee = { latest_charge: { id: 'ch_1', balance_transaction: { fee: 2137 } } }

  async function correr(respuestas: object[], estado = 'pagado') {
    const rpc = vi.fn(async (nombre: string) =>
      nombre === 'registrar_pago_en_linea'
        ? { data: { estado, pagos: [] }, error: null }
        : { data: { ajustado: true, accion: 'actualizado', importe: 21.37 }, error: null },
    )
    const retrieve = vi.fn()
    for (const r of respuestas) retrieve.mockResolvedValueOnce(r)
    retrieve.mockResolvedValue(sinFee)
    const tareas: (() => Promise<void>)[] = []
    const esperar = vi.fn(async () => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    await registrarIntentoPagado({ rpc } as never, INTENTO, 'pi_1', {
      pagos: () => ({ retrieve }) as never,
      despues: (t) => tareas.push(t),
      esperar,
    })
    for (const t of tareas) await t()
    return { rpc, retrieve, esperar, tareas }
  }

  it('sin comisión al registrar: reintenta y ajusta cuando llega', async () => {
    const { rpc, retrieve, esperar } = await correr([sinFee, sinFee, conFee])
    expect(retrieve).toHaveBeenCalledTimes(3)
    expect(esperar).toHaveBeenCalledTimes(2)
    expect(esperar).toHaveBeenCalledWith(3000)
    expect(rpc).toHaveBeenCalledWith('ajustar_comision_stripe', { p_intento_id: 7, p_comision_stripe: 21.37 })
  })

  it('a lo más 3 reintentos; si nunca llega no ajusta', async () => {
    const { rpc, retrieve, esperar } = await correr([sinFee])
    expect(retrieve).toHaveBeenCalledTimes(4)
    expect(esperar).toHaveBeenCalledTimes(3)
    expect(rpc).not.toHaveBeenCalledWith('ajustar_comision_stripe', expect.anything())
  })

  it('con comisión al registrar no reintenta', async () => {
    const { rpc, retrieve, esperar } = await correr([conFee])
    expect(retrieve).toHaveBeenCalledTimes(1)
    expect(esperar).not.toHaveBeenCalled()
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('si el intento no quedó pagado no hay tarea posterior', async () => {
    const { tareas, retrieve } = await correr([sinFee], 'revisar')
    expect(tareas).toHaveLength(0)
    expect(retrieve).toHaveBeenCalledTimes(1)
  })
})
