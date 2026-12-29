import { describe, expect, it, vi } from 'vitest'
import { callsOf, fakeQuery } from '@/test/fake-query'
import { CUENTAS_SERVICIO, SIN_TIPO_CUOTA } from './components/domicilios-filters'
import { listDomiciliosPagina, resumenDomicilios, type FiltrosDomicilios } from './queries'

const filtros = (o: Partial<FiltrosDomicilios> = {}): FiltrosDomicilios => ({
  q: '', estatus: null, tipoCuota: null, acceso: null, ...o,
})

function cliente(resultado: { data?: unknown; count?: number } = { data: [], count: 0 }) {
  const q = fakeQuery(resultado)
  const rpc = vi.fn(() => q)
  return { sb: { rpc } as never, rpc, q }
}

describe('listDomiciliosPagina · cuentas de servicio', () => {
  it('"Cuentas de servicio" no manda tipo de cuota y filtra es_servicio = true', async () => {
    const { sb, rpc, q } = cliente()
    await listDomiciliosPagina(sb, filtros({ tipoCuota: CUENTAS_SERVICIO }), 1)
    expect(rpc).toHaveBeenCalledWith('buscar_domicilios', expect.objectContaining({ p_tipo_cuota: undefined }), { count: 'exact' })
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['es_servicio', true]])
  })

  it('"Sin asignar" deja fuera las cuentas de servicio', async () => {
    const { sb, rpc, q } = cliente()
    await listDomiciliosPagina(sb, filtros({ tipoCuota: SIN_TIPO_CUOTA }), 1)
    expect(rpc).toHaveBeenCalledWith('buscar_domicilios', expect.objectContaining({ p_tipo_cuota: SIN_TIPO_CUOTA }), { count: 'exact' })
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['es_servicio', false]])
  })

  it('sin filtro de tipo lista todo (domicilios y cuentas de servicio)', async () => {
    const { sb, q } = cliente()
    await listDomiciliosPagina(sb, filtros(), 1)
    expect(callsOf(q, 'eq')).toHaveLength(0)
  })
})

describe('resumenDomicilios · cuentas de servicio', () => {
  it('con "Cuentas de servicio" no cuenta nada (no son unidades) y no consulta', async () => {
    const rpc = vi.fn()
    expect(await resumenDomicilios({ rpc } as never, filtros({ tipoCuota: CUENTAS_SERVICIO }))).toEqual({
      total: 0, alCorriente: 0, morosos: 0,
    })
    expect(rpc).not.toHaveBeenCalled()
  })
})
