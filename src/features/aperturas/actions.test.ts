import { beforeEach, describe, expect, test, vi } from 'vitest'
import { AccessCoreError } from '@/lib/access-core/errores'
import { abrirSalida } from '@/lib/access-core/salidas'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { createAdminClient } from '@/lib/supabase/admin'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { abrirDesdeCaseta } from './actions'
import {
  MSG_DOMICILIO_REQUERIDO,
  MSG_LIMITE,
  MSG_MOTIVO,
  MSG_NOTA_LARGA,
  MSG_NOTA_REQUERIDA,
  MSG_NO_DISPONIBLE,
  MSG_SIN_TITULAR,
  requestedByVigilancia,
} from './motivos'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/lib/access-core/salidas', async (orig) => ({
  ...(await orig<typeof import('@/lib/access-core/salidas')>()),
  abrirSalida: vi.fn(),
}))

const guardia = { id: 'g1', email: 'g@b.c', userName: 'Gus', roleName: 'vigilancia', isActive: true, fraccionamientoId: 5 }

function montar({
  salida = { salida_id: 's-1', nombre: 'Pluma caseta' } as unknown,
  fracc = { instalacion_id: 'inst-1', titular_vigilancia_id: 'tit-v' } as unknown,
  dom = { id: 9 } as unknown,
  count = 0,
} = {}) {
  const salidas = fakeQuery({ data: salida })
  const fraccionamientos = fakeQuery({ data: fracc })
  const domicilios = fakeQuery({ data: dom })
  const conteo = fakeQuery({ count })
  const insert = fakeQuery()
  const db = fakeSupabase({ vigilancia_salidas: salidas, fraccionamientos, domicilios, aperturas_remotas: [conteo, insert] })
  vi.mocked(createAdminClient).mockReturnValue(db as never)
  return { salidas, fraccionamientos, domicilios, conteo, insert }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentUser).mockResolvedValue(guardia as never)
  vi.mocked(abrirSalida).mockResolvedValue({ command_id: 'c', status: 'opened', reason: 0, detail: null })
})

describe('abrirDesdeCaseta', () => {
  test('otro rol: sin permiso y sin consultar', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...guardia, roleName: 'administrador' } as never)
    expect(await abrirDesdeCaseta('s-1', 'emergencia')).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  test.each([
    ['xyz', null, null, MSG_MOTIVO],
    ['visita', null, null, MSG_DOMICILIO_REQUERIDO],
    ['otro', null, '   ', MSG_NOTA_REQUERIDA],
    ['emergencia', null, 'x'.repeat(121), MSG_NOTA_LARGA],
  ])('validación: %s', async (motivo, dom, nota, error) => {
    montar()
    expect(await abrirDesdeCaseta('s-1', motivo, dom, nota)).toEqual({ ok: false, error })
    expect(createAdminClient).not.toHaveBeenCalled()
    expect(abrirSalida).not.toHaveBeenCalled()
  })

  test('sin titular de vigilancia: mensaje, no llama a access-core y registra no_disponible', async () => {
    // Sin titular, la primera consulta a aperturas_remotas es el registro (no hay conteo).
    const q = montar({ fracc: { instalacion_id: 'inst-1', titular_vigilancia_id: null } })
    expect(await abrirDesdeCaseta('s-1', 'emergencia')).toEqual({ ok: false, error: MSG_SIN_TITULAR })
    expect(abrirSalida).not.toHaveBeenCalled()
    expect(callsOf(q.conteo, 'insert')[0].args[0]).toMatchObject({
      resultado: 'no_disponible',
      detalle: 'sin titular de vigilancia',
      origen: 'vigilancia',
      motivo: 'emergencia',
    })
  })

  test('salida no habilitada para vigilancia: rechaza sin llamar a access-core ni registrar', async () => {
    const q = montar({ salida: null })
    expect(await abrirDesdeCaseta('s-9', 'emergencia')).toEqual({ ok: false, error: MSG_NO_DISPONIBLE })
    expect(callsOf(q.salidas, 'eq').map((c) => c.args)).toEqual([['fraccionamiento_id', 5], ['salida_id', 's-9']])
    expect(abrirSalida).not.toHaveBeenCalled()
    expect(callsOf(q.conteo, 'insert')).toHaveLength(0)
  })

  test('salidaId inválido: no consulta', async () => {
    expect(await abrirDesdeCaseta('' as string, 'emergencia')).toEqual({ ok: false, error: MSG_NO_DISPONIBLE })
    expect(await abrirDesdeCaseta(3 as unknown as string, 'emergencia')).toEqual({ ok: false, error: MSG_NO_DISPONIBLE })
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  test('abre con el titular de vigilancia y registra origen, motivo, domicilio y nota', async () => {
    const q = montar()
    expect(await abrirDesdeCaseta('s-1', 'visita', 9, '  Juan  Pérez ')).toEqual({ ok: true, data: { status: 'opened' } })
    expect(abrirSalida).toHaveBeenCalledWith('inst-1', 's-1', { holderId: 'tit-v', requestedBy: 'Vigilancia · Gus' })
    expect(callsOf(q.domicilios, 'eq').map((c) => c.args)).toEqual([['id', 9], ['fraccionamiento_id', 5]])
    expect(callsOf(q.insert, 'insert')[0].args[0]).toEqual({
      fraccionamiento_id: 5,
      domicilio_id: 9,
      boton_id: null,
      salida_id: 's-1',
      salida_nombre: 'Pluma caseta',
      user_id: 'g1',
      resultado: 'opened',
      detalle: 'motivo 0',
      origen: 'vigilancia',
      motivo: 'visita',
      nota: 'Juan Pérez',
    })
  })

  test('denegado por el panel: devuelve el status y lo registra', async () => {
    vi.mocked(abrirSalida).mockResolvedValue({ command_id: 'c', status: 'denied', reason: 3, detail: 'Sin permiso' })
    const q = montar()
    expect(await abrirDesdeCaseta('s-1', 'paqueteria')).toEqual({ ok: true, data: { status: 'denied' } })
    expect(callsOf(q.insert, 'insert')[0].args[0]).toMatchObject({ resultado: 'denied', domicilio_id: null, origen: 'vigilancia' })
  })

  test('límite: 10 en 60 s registra "limite" sin llamar a access-core', async () => {
    const q = montar({ count: 10 })
    expect(await abrirDesdeCaseta('s-1', 'emergencia')).toEqual({ ok: false, error: MSG_LIMITE })
    expect(abrirSalida).not.toHaveBeenCalled()
    expect(callsOf(q.conteo, 'eq')[0].args).toEqual(['user_id', 'g1'])
    expect(callsOf(q.insert, 'insert')[0].args[0]).toMatchObject({ resultado: 'limite', origen: 'vigilancia' })
  })

  test('access-core 404: no disponible y registra', async () => {
    vi.mocked(abrirSalida).mockRejectedValue(new AccessCoreError(404, 'not_found', 'x'))
    const q = montar()
    expect(await abrirDesdeCaseta('s-1', 'emergencia')).toEqual({ ok: false, error: MSG_NO_DISPONIBLE })
    expect(callsOf(q.insert, 'insert')[0].args[0]).toMatchObject({ resultado: 'no_disponible' })
  })

  test('requestedBy: máximo 120 caracteres', () => {
    expect(requestedByVigilancia('a'.repeat(200))).toHaveLength(120)
    expect(requestedByVigilancia('')).toBe('Vigilancia · Guardia')
  })
})
