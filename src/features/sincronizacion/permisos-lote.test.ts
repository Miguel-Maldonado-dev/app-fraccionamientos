// @vitest-environment node
import { createHash } from 'node:crypto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fake-db'
import { apiFalsa, tarea } from './test-helpers'

vi.mock('server-only', () => ({}))

import { AccessCoreError } from '@/lib/access-core'
import type { Contexto } from './operaciones'
import { asignarEnGrupo } from './permisos-lote'

const INST = 'inst-1'
let api: ReturnType<typeof apiFalsa>

beforeEach(() => {
  api = apiFalsa()
})

const dom = (id: number, titular: string | null, asignado: string | null = 'A') =>
  ({ id, fraccionamiento_id: 7, titular_id: titular, perfil_asignado_id: asignado })

/** Deseado por domicilio; cada valor puede ser una lista de lecturas sucesivas. */
function contexto(
  domicilios: ReturnType<typeof dom>[],
  deseados: Record<number, string | null | (string | null)[]>,
  fraccionamientos: Record<string, unknown>[] = [],
) {
  const rpc = vi.fn(async (_n: string, args: { p_domicilio_id: number }) => {
    const d = deseados[args.p_domicilio_id]
    const v = Array.isArray(d) ? (d.length > 1 ? d.shift() : d[0]) : d
    return { data: v ?? null, error: null }
  })
  const db = fakeDb({ domicilios, fraccionamientos }, rpc as never)
  const ctx: Contexto = { admin: db.client as never, instalacionId: INST, api: api as never }
  return { db, ctx }
}

const llave = (perfil: string, ids: string[]) =>
  `asignar:${perfil}:${createHash('sha256').update([...ids].sort().join(',')).digest('hex')}`

const asignar = (domicilio_id: number) => tarea({ operacion: 'asignar', domicilio_id })

describe('asignarEnGrupo', () => {
  it('3 domicilios de A a B: 1 listarPerfiles y 2 PUT', async () => {
    const { db, ctx } = contexto([dom(1, 'h1'), dom(2, 'h2'), dom(3, 'h3')], { 1: 'B', 2: 'B', 3: 'B' })
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1', 'h2', 'h3', 'h9'] },
      { id: 'B', name: 'B', holder_ids: ['h8'] },
    ])
    const ts = [asignar(1), asignar(2), asignar(3)]
    const { llamadas, resultados } = await asignarEnGrupo(ctx, ts)
    expect(api.listarPerfiles).toHaveBeenCalledTimes(1)
    expect(api.asignarTitulares).toHaveBeenCalledTimes(2)
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'A', ['h9'], llave('A', ['h9']))
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'B', ['h8', 'h1', 'h2', 'h3'], llave('B', ['h1', 'h2', 'h3', 'h8']))
    expect(llamadas).toBe(3)
    for (const t of ts) expect(resultados.get(t.id)).toEqual({ ok: true })
    expect(db.tablas.domicilios.map((d) => d.perfil_asignado_id)).toEqual(['B', 'B', 'B'])
  })

  it('la llave es asignar:B:<sha256> y se repite igual con la misma lista', async () => {
    const perfiles = () => [{ id: 'A', name: 'A', holder_ids: [] }, { id: 'B', name: 'B', holder_ids: [] }]
    api.listarPerfiles.mockImplementation(async () => perfiles())
    const llaves: string[] = []
    api.asignarTitulares.mockImplementation((async (_i: string, _p: string, _h: string[], k: string) => {
      llaves.push(k)
      return { id: 'B', name: 'B', holder_ids: [] }
    }) as never)
    for (let i = 0; i < 2; i++) {
      const { ctx } = contexto([dom(1, 'h1', null), dom(2, 'h2', null)], { 1: 'B', 2: 'B' })
      await asignarEnGrupo(ctx, [asignar(2), asignar(1)])
    }
    expect(llaves[0]).toMatch(/^asignar:B:[0-9a-f]{64}$/)
    expect(llaves[0]).toBe(llave('B', ['h1', 'h2']))
    expect(llaves[1]).toBe(llaves[0])
  })

  it('conserva al titular de vigilancia en su perfil aunque la lectura no lo traiga', async () => {
    const fracc = { id: 7, titular_vigilancia_id: 'tv', perfil_vigilancia_id: 'A' }
    const { ctx } = contexto([dom(1, 'h1')], { 1: 'B' }, [fracc])
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1', 'h9'] }, // lectura previa al PUT de la consola: sin 'tv'
      { id: 'B', name: 'B', holder_ids: [] },
      { id: 'C', name: 'C', holder_ids: ['h7'] },
    ])
    await asignarEnGrupo(ctx, [asignar(1)])
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'A', ['h9', 'tv'], llave('A', ['h9', 'tv']))
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'B', ['h1'], llave('B', ['h1']))
    expect(api.asignarTitulares).toHaveBeenCalledTimes(2)
  })

  it('no agrega al titular de vigilancia a otros perfiles', async () => {
    const fracc = { id: 7, titular_vigilancia_id: 'tv', perfil_vigilancia_id: 'C' }
    const { ctx } = contexto([dom(1, 'h1')], { 1: 'B' }, [fracc])
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1'] },
      { id: 'B', name: 'B', holder_ids: [] },
      { id: 'C', name: 'C', holder_ids: ['tv'] },
    ])
    await asignarEnGrupo(ctx, [asignar(1)])
    expect(api.asignarTitulares.mock.calls.map((c) => [(c as unknown[])[1], (c as unknown[])[2]])).toEqual([
      ['A', []],
      ['B', ['h1']],
    ])
  })

  it('un perfil cuya lista no cambia no recibe PUT', async () => {
    const { ctx } = contexto([dom(1, 'h1'), dom(2, 'h2')], { 1: 'B', 2: 'A' })
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1', 'h2'] },
      { id: 'B', name: 'B', holder_ids: [] },
      { id: 'C', name: 'C', holder_ids: ['h7'] },
    ])
    const { llamadas } = await asignarEnGrupo(ctx, [asignar(1), asignar(2)])
    expect(api.asignarTitulares).toHaveBeenCalledTimes(2)
    expect(api.asignarTitulares.mock.calls.map((c) => (c as unknown[])[1])).toEqual(['A', 'B'])
    expect(llamadas).toBe(3)
  })

  it('un deseado inexistente deja esa tarea en error y las demás en ok', async () => {
    const { db, ctx } = contexto([dom(1, 'h1'), dom(2, 'h2')], { 1: 'X', 2: 'B' })
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1', 'h2'] },
      { id: 'B', name: 'B', holder_ids: [] },
    ])
    const [t1, t2] = [asignar(1), asignar(2)]
    const { resultados } = await asignarEnGrupo(ctx, [t1, t2])
    const r1 = resultados.get(t1.id)
    expect(r1?.ok).toBe(false)
    expect(r1 && !r1.ok && r1.error.message).toBe('El permiso configurado ya no existe en access-core')
    expect(resultados.get(t2.id)).toEqual({ ok: true })
    // h1 no se toca: sigue en A.
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'A', ['h1'], llave('A', ['h1']))
    expect(db.tablas.domicilios[0].perfil_asignado_id).toBe('A')
  })

  it('un domicilio sin titular queda en error MSG_SIN_TITULAR', async () => {
    const { ctx } = contexto([dom(1, null)], { 1: 'B' })
    const t = asignar(1)
    const { resultados, llamadas } = await asignarEnGrupo(ctx, [t])
    const r = resultados.get(t.id)
    expect(r && !r.ok && r.error.message).toBe('El domicilio aún no está sincronizado')
    expect(llamadas).toBe(0)
  })

  it('un deseado que cambia después de aplicar provoca una reaplicación individual', async () => {
    const { db, ctx } = contexto([dom(1, 'h1'), dom(2, 'h2')], { 1: ['B', 'A', 'A'], 2: 'B' })
    api.listarPerfiles
      .mockResolvedValueOnce([
        { id: 'A', name: 'A', holder_ids: ['h1', 'h2'] },
        { id: 'B', name: 'B', holder_ids: [] },
      ])
      .mockResolvedValueOnce([
        { id: 'A', name: 'A', holder_ids: [] },
        { id: 'B', name: 'B', holder_ids: ['h1', 'h2'] },
      ])
    const [t1, t2] = [asignar(1), asignar(2)]
    const { llamadas, resultados } = await asignarEnGrupo(ctx, [t1, t2])
    expect(api.listarPerfiles).toHaveBeenCalledTimes(2)
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'A', ['h1'], `${t1.id}:A`)
    expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'B', ['h2'], `${t1.id}:B`)
    // 1 lectura + 2 PUT agrupados + 1 lectura + 2 PUT individuales.
    expect(llamadas).toBe(6)
    expect(resultados.get(t1.id)).toEqual({ ok: true })
    expect(resultados.get(t2.id)).toEqual({ ok: true })
    expect(db.tablas.domicilios[0].perfil_asignado_id).toBe('A')
  })

  it('un PUT con 500 deja todas las tareas válidas con ese error', async () => {
    const { db, ctx } = contexto([dom(1, 'h1'), dom(2, 'h2'), dom(3, 'h3')], { 1: 'B', 2: 'B', 3: 'X' })
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1', 'h2'] },
      { id: 'B', name: 'B', holder_ids: [] },
    ])
    const err = new AccessCoreError(500, 'internal', 'Falla')
    api.asignarTitulares.mockRejectedValue(err)
    const [t1, t2, t3] = [asignar(1), asignar(2), asignar(3)]
    const { resultados } = await asignarEnGrupo(ctx, [t1, t2, t3])
    expect(resultados.get(t1.id)).toEqual({ ok: false, error: err })
    expect(resultados.get(t2.id)).toEqual({ ok: false, error: err })
    const r3 = resultados.get(t3.id)
    expect(r3 && !r3.ok && r3.error.message).toBe('El permiso configurado ya no existe en access-core')
    expect(db.tablas.domicilios.map((d) => d.perfil_asignado_id)).toEqual(['A', 'A', 'A'])
  })

  it('un PUT con 429 relanza', async () => {
    const { ctx } = contexto([dom(1, 'h1')], { 1: 'B' })
    api.listarPerfiles.mockResolvedValue([
      { id: 'A', name: 'A', holder_ids: ['h1'] },
      { id: 'B', name: 'B', holder_ids: [] },
    ])
    api.asignarTitulares.mockRejectedValue(new AccessCoreError(429, 'rate_limited', 'Espera', 30))
    await expect(asignarEnGrupo(ctx, [asignar(1)])).rejects.toMatchObject({ status: 429 })
  })

  it('un error de listarPerfiles que no es 429 llega a todas las tareas', async () => {
    const { ctx } = contexto([dom(1, 'h1'), dom(2, 'h2')], { 1: 'B', 2: 'B' })
    const err = new AccessCoreError(503, 'unavailable', 'Caído')
    api.listarPerfiles.mockRejectedValue(err)
    const [t1, t2] = [asignar(1), asignar(2)]
    const { resultados, llamadas } = await asignarEnGrupo(ctx, [t1, t2])
    expect(resultados.get(t1.id)).toEqual({ ok: false, error: err })
    expect(resultados.get(t2.id)).toEqual({ ok: false, error: err })
    expect(llamadas).toBe(1)
  })
})
