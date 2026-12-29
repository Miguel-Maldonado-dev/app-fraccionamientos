import { describe, expect, test, vi } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { construirSnapshot } from './snapshot'

vi.mock('@/features/fraccionamientos/queries', () => ({
  getLimitesDomicilio: vi.fn().mockResolvedValue({ maxResidentes: 5, maxTarjetas: 5, maxControles: 2 }),
}))

describe('construirSnapshot · cuentas de servicio', () => {
  test('direcciones incluye las cuentas de servicio; domiciliosOcupados solo cuenta domicilios normales', async () => {
    const domicilios = fakeQuery({
      data: [
        { id: 1, direccion: 'Casa 1', es_servicio: false },
        { id: 2, direccion: 'Casa 2', es_servicio: false },
        { id: 3, direccion: 'Basura', es_servicio: true },
      ],
    })
    const sb = fakeSupabase({
      domicilios,
      conceptos_pago: fakeQuery({ data: [] }),
      tarjetas_acceso: fakeQuery({ data: [] }),
      controles_acceso: fakeQuery({ data: [] }),
      cuentas_residente: fakeQuery({ data: [] }),
      fraccionamientos: fakeQuery({ data: { max_domicilios: 100 } }),
    })
    const snap = await construirSnapshot(sb as never, 7, [])
    expect(callsOf(domicilios, 'select')[0].args[0]).toContain('es_servicio')
    expect(snap.direcciones.size).toBe(3)
    expect(snap.direcciones.get('BASURA')).toBe(3)
    expect(snap.domiciliosOcupados).toBe(2)
    expect(snap.maxDomicilios).toBe(100)
  })
})
