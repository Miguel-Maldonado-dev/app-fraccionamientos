import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const listarQrInstalacion = vi.hoisted(() => vi.fn())
vi.mock('@/lib/access-core/qr', () => ({ listarQrInstalacion: (...a: unknown[]) => listarQrInstalacion(...a) }))

type Llamada = { tabla: string; ops: [string, unknown[]][] }
const llamadas: Llamada[] = []
let respuestas: Record<string, unknown> = {}
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(tabla: string) {
      const l: Llamada = { tabla, ops: [] }
      llamadas.push(l)
      const res = () => (respuestas[tabla] ?? { data: [], error: null }) as object
      const b: Record<string, unknown> = {
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(res()).then(ok, ko),
        maybeSingle: () => Promise.resolve(res()),
      }
      for (const m of ['select', 'eq', 'in', 'gte', 'lt', 'order', 'limit']) {
        b[m] = (...a: unknown[]) => {
          l.ops.push([m, a])
          return b
        }
      }
      return b
    },
  }),
}))

import { inicioDelDia, listAperturasVigilancia, pasesQrVigentesHoy } from './queries'

const qr = (o: Record<string, unknown>) => ({
  id: 'q',
  holder_id: 'h1',
  holder_name: 'X',
  code: 1,
  label: 'Visita Pedro',
  valid_from: '2026-11-30T10:00:00Z',
  valid_until: '2026-11-30T23:00:00Z',
  max_uses: 1,
  status: 'active',
  created_at: '',
  origin: 'cloud',
  ...o,
})

beforeEach(() => {
  vi.clearAllMocks()
  llamadas.length = 0
  respuestas = {}
})

describe('inicioDelDia', () => {
  it('usa la zona de la app (Ciudad de México, UTC−6)', () => {
    expect(inicioDelDia('2026-11-30')).toBe('2026-11-30T06:00:00.000Z')
  })
})

describe('pasesQrVigentesHoy', () => {
  it('lista la instalación sin holder_id, filtra por vigencia y mapea el domicilio', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-11-30T18:00:00Z'))
    respuestas = {
      fraccionamientos: { data: { instalacion_id: 'inst-1' }, error: null },
      domicilios: { data: [{ direccion: 'Calle 1 #2', titular_id: 'h1' }], error: null },
    }
    listarQrInstalacion.mockImplementation(async (_i: string, status: string) =>
      status === 'active'
        ? [qr({ id: 'a' }), qr({ id: 'vencido', valid_until: '2026-11-30T17:00:00Z' }), qr({ id: 'otro', holder_id: 'h9' })]
        : [qr({ id: 'manana', status: 'pending', valid_from: '2026-12-01T15:00:00Z', valid_until: '2026-12-01T20:00:00Z' }),
           qr({ id: 'tarde', status: 'pending', valid_from: '2026-11-30T20:00:00Z', valid_until: '2026-11-30T22:00:00Z' })],
    )
    const r = await pasesQrVigentesHoy(5)
    vi.useRealTimers()
    expect(listarQrInstalacion).toHaveBeenCalledWith('inst-1', 'active')
    expect(listarQrInstalacion).toHaveBeenCalledWith('inst-1', 'pending')
    expect(r).toEqual({
      ok: true,
      pases: [
        { id: 'tarde', domicilio: 'Calle 1 #2', nombre: 'Visita Pedro', hasta: '2026-11-30T22:00:00Z' },
        { id: 'a', domicilio: 'Calle 1 #2', nombre: 'Visita Pedro', hasta: '2026-11-30T23:00:00Z' },
        { id: 'otro', domicilio: null, nombre: 'Visita Pedro', hasta: '2026-11-30T23:00:00Z' },
      ],
    })
    const doms = llamadas.find((l) => l.tabla === 'domicilios')!
    expect(doms.ops).toContainEqual(['eq', ['fraccionamiento_id', 5]])
  })

  it('si access-core falla devuelve ok: false', async () => {
    respuestas = { fraccionamientos: { data: { instalacion_id: 'inst-1' }, error: null } }
    listarQrInstalacion.mockRejectedValue(new Error('500'))
    expect(await pasesQrVigentesHoy(5)).toEqual({ ok: false })
  })

  it('sin instalación no llama a access-core', async () => {
    respuestas = { fraccionamientos: { data: { instalacion_id: null }, error: null } }
    expect(await pasesQrVigentesHoy(5)).toEqual({ ok: false })
    expect(listarQrInstalacion).not.toHaveBeenCalled()
  })
})

describe('listAperturasVigilancia', () => {
  it('filtra por fraccionamiento, origen vigilancia, rango y guardia', async () => {
    respuestas = {
      aperturas_remotas: {
        data: [
          { id: 1, created_at: 'x', user_id: 'u1', boton_id: 3, salida_nombre: null, domicilio_id: 4, motivo: 'visita', nota: null, resultado: 'opened' },
          { id: 2, created_at: 'y', user_id: 'u1', boton_id: null, salida_nombre: 'Portón norte', domicilio_id: null, motivo: 'emergencia', nota: null, resultado: 'opened' },
        ],
        count: 2,
        error: null,
      },
      app_botones: { data: [{ id: 3, nombre: 'Pluma' }], error: null },
      domicilios: { data: [{ id: 4, direccion: 'Calle 4' }], error: null },
    }
    const r = await listAperturasVigilancia(5, { desde: '2026-11-30', hasta: '2026-11-30' }, { userId: 'u1', limite: 5 })
    const ops = llamadas.find((l) => l.tabla === 'aperturas_remotas')!.ops
    expect(ops).toContainEqual(['eq', ['fraccionamiento_id', 5]])
    expect(ops).toContainEqual(['eq', ['origen', 'vigilancia']])
    expect(ops).toContainEqual(['eq', ['user_id', 'u1']])
    expect(ops).toContainEqual(['gte', ['created_at', '2026-11-30T06:00:00.000Z']])
    expect(ops).toContainEqual(['lt', ['created_at', '2026-12-01T06:00:00.000Z']])
    expect(ops).toContainEqual(['limit', [5]])
    expect(r).toEqual({
      total: 2,
      filas: [
        { id: 1, fecha: 'x', guardia: null, acceso: 'Pluma', motivo: 'visita', nota: null, domicilio: 'Calle 4', resultado: 'opened' },
        { id: 2, fecha: 'y', guardia: null, acceso: 'Portón norte', motivo: 'emergencia', nota: null, domicilio: null, resultado: 'opened' },
      ],
    })
  })
})
