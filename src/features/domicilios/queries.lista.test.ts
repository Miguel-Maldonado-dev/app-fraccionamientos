import { describe, expect, it, vi } from 'vitest'
import { callsOf, fakeQuery } from '@/test/fake-query'
import { SIN_TIPO_CUOTA } from './components/domicilios-filters'
import { contarDomiciliosPorVista, listDomiciliosPagina, resumenDomicilios, type FiltrosDomicilios } from './queries'

const filtros = (o: Partial<FiltrosDomicilios> = {}): FiltrosDomicilios => ({
  q: '', estatus: null, tipoCuota: null, acceso: null, vista: 'domicilios', ...o,
})

function cliente(resultado: { data?: unknown; count?: number } = { data: [], count: 0 }) {
  const q = fakeQuery(resultado)
  const rpc = vi.fn(() => q)
  return { sb: { rpc } as never, rpc, q }
}

describe('listDomiciliosPagina · vistas', () => {
  it('vista servicio: sin tipo de cuota ni estatus, solo es_servicio = true', async () => {
    const { sb, rpc, q } = cliente()
    await listDomiciliosPagina(sb, filtros({ vista: 'servicio', tipoCuota: 'Mensual', estatus: 'Moroso' }), 1)
    expect(rpc).toHaveBeenCalledWith(
      'buscar_domicilios',
      expect.objectContaining({ p_tipo_cuota: undefined, p_estatus: undefined }),
      { count: 'exact' },
    )
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['es_servicio', true]])
  })

  it('vista domicilios: deja fuera las cuentas de servicio, también con "Sin asignar"', async () => {
    const { sb, rpc, q } = cliente()
    await listDomiciliosPagina(sb, filtros({ tipoCuota: SIN_TIPO_CUOTA }), 1)
    expect(rpc).toHaveBeenCalledWith('buscar_domicilios', expect.objectContaining({ p_tipo_cuota: SIN_TIPO_CUOTA }), { count: 'exact' })
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['es_servicio', false]])
  })

  it('vista domicilios sin filtros también excluye cuentas de servicio', async () => {
    const { sb, q } = cliente()
    await listDomiciliosPagina(sb, filtros(), 1)
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['es_servicio', false]])
  })
})

describe('resumenDomicilios · vistas', () => {
  it('en la vista servicio no cuenta nada y no consulta', async () => {
    const rpc = vi.fn()
    expect(await resumenDomicilios({ rpc } as never, filtros({ vista: 'servicio' }))).toEqual({
      total: 0, alCorriente: 0, morosos: 0,
    })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('contarDomiciliosPorVista', () => {
  it('cuenta domicilios y cuentas de servicio por separado', async () => {
    const q1 = fakeQuery({ count: 128 })
    const q2 = fakeQuery({ count: 3 })
    const from = vi.fn().mockReturnValueOnce(q1).mockReturnValueOnce(q2)
    expect(await contarDomiciliosPorVista({ from } as never, 7)).toEqual({ domicilios: 128, servicio: 3 })
    expect(from).toHaveBeenCalledWith('domicilios')
    expect(callsOf(q1, 'select')[0].args).toEqual(['id', { count: 'exact', head: true }])
    expect(callsOf(q1, 'eq').map((c) => c.args)).toEqual([['fraccionamiento_id', 7], ['es_servicio', false]])
    expect(callsOf(q2, 'eq').map((c) => c.args)).toEqual([['fraccionamiento_id', 7], ['es_servicio', true]])
  })

  it('con error lanza un mensaje claro', async () => {
    const from = vi.fn(() => fakeQuery({ error: { message: 'boom' } }))
    await expect(contarDomiciliosPorVista({ from } as never, 7)).rejects.toThrow('No se pudieron contar los domicilios: boom')
  })
})
