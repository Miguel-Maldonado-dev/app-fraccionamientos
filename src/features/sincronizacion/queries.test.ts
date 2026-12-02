import { describe, expect, test } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { estadoDeEntidades, estadoDomicilio, listTareasAbiertas, resumenSincronizacion } from './queries'

describe('estadoDeEntidades', () => {
  test('lee la vista de última tarea por entidad', async () => {
    const q = fakeQuery({
      data: [
        { id: 'a', entidad_id: 1, estado: 'error', ultimo_error: 'x' },
        { id: 'c', entidad_id: 2, estado: 'pendiente', ultimo_error: null },
      ],
    })
    const sb = fakeSupabase({ sincronizaciones_ultimas: q }) as never
    const m = await estadoDeEntidades(sb, 4, 'tarjeta', [1, 2])
    expect(m.get(1)).toEqual({ estado: 'error', error: 'x', tareaId: 'a' })
    expect(m.get(2)).toEqual({ estado: 'pendiente', error: null, tareaId: 'c' })
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['entidad', 'tarjeta'], ['fraccionamiento_id', 4]])
    expect(callsOf(q, 'in')[0].args).toEqual(['entidad_id', [1, 2]])
  })

  test('sin ids no consulta', async () => {
    const sb = fakeSupabase({}) as never
    expect((await estadoDeEntidades(sb, null, 'control', [])).size).toBe(0)
  })

  test('sin fraccionamiento no filtra por él', async () => {
    const q = fakeQuery({ data: [] })
    await estadoDeEntidades(fakeSupabase({ sincronizaciones_ultimas: q }) as never, null, 'control', [1])
    expect(callsOf(q, 'eq').map((c) => c.args[0])).toEqual(['entidad'])
  })

  test('propaga el error', async () => {
    const sb = fakeSupabase({ sincronizaciones_ultimas: fakeQuery({ error: { message: 'boom' } }) }) as never
    await expect(estadoDeEntidades(sb, 1, 'tarjeta', [1])).rejects.toThrow('boom')
  })
})

describe('estadoDomicilio', () => {
  test('última tarea del domicilio', async () => {
    const q = fakeQuery({
      data: [
        { id: 'd', entidad_id: null, estado: 'ok', ultimo_error: null, created_at: '2' },
        { id: 'e', entidad_id: null, estado: 'error', ultimo_error: 'old', created_at: '1' },
      ],
    })
    const r = await estadoDomicilio(fakeSupabase({ sincronizaciones_acceso: q }) as never, 1, 8)
    expect(r).toEqual({ estado: 'ok', error: null, tareaId: 'd' })
    expect(callsOf(q, 'eq').map((c) => c.args)).toEqual([['domicilio_id', 8], ['entidad', 'domicilio'], ['fraccionamiento_id', 1]])
  })

  test('modo consola excluye las tareas asignar (no revela el estado de pago)', async () => {
    const q = fakeQuery({ data: [] })
    await estadoDomicilio(fakeSupabase({ sincronizaciones_acceso: q }) as never, 1, 8, { consola: true })
    expect(callsOf(q, 'neq')[0].args).toEqual(['operacion', 'asignar'])
  })

  test('sin modo consola no excluye asignar', async () => {
    const q = fakeQuery({ data: [] })
    await estadoDomicilio(fakeSupabase({ sincronizaciones_acceso: q }) as never, 1, 8)
    expect(callsOf(q, 'neq')).toEqual([])
  })

  test('sin tareas devuelve null', async () => {
    const q = fakeQuery({ data: [] })
    expect(await estadoDomicilio(fakeSupabase({ sincronizaciones_acceso: q }) as never, null, 8)).toBeNull()
  })
})

describe('listTareasAbiertas', () => {
  test('pagina la vista con la dirección, sin segunda consulta', async () => {
    const tareas = fakeQuery({
      data: [
        { id: 'a', domicilio_id: 5, estado: 'error', direccion: 'Calle 1' },
        { id: 'b', domicilio_id: null, estado: 'pendiente', direccion: null },
      ],
      count: 2,
    })
    const sb = fakeSupabase({ sincronizaciones_abiertas: tareas })
    const r = await listTareasAbiertas(sb as never, 1, { estado: 'error', pagina: 1 })
    expect(sb.from).toHaveBeenCalledTimes(1)
    expect(callsOf(tareas, 'select')[0].args).toEqual(['*', { count: 'exact' }])
    expect(callsOf(tareas, 'eq').map((c) => c.args)).toEqual([['fraccionamiento_id', 1], ['estado', 'error']])
    expect(callsOf(tareas, 'order').map((c) => c.args)).toEqual([['created_at', { ascending: true }], ['id', { ascending: true }]])
    expect(callsOf(tareas, 'range')[0].args).toEqual([0, 49])
    expect(r.total).toBe(2)
    expect(r.filas.map((t) => [t.id, t.direccion])).toEqual([['a', 'Calle 1'], ['b', null]])
  })

  test('página 3 pide el rango 100–149', async () => {
    const tareas = fakeQuery({ data: [{ id: 'z' }], count: 101 })
    const r = await listTareasAbiertas(fakeSupabase({ sincronizaciones_abiertas: tareas }) as never, null, { pagina: 3 })
    expect(callsOf(tareas, 'range')[0].args).toEqual([100, 149])
    expect(callsOf(tareas, 'eq')).toEqual([])
    expect(r.paginas).toBe(3)
  })

  test('modo consola oculta ultimo_error de las tareas asignar', async () => {
    const tareas = fakeQuery({
      data: [
        { id: 'a', domicilio_id: null, operacion: 'asignar', estado: 'error', ultimo_error: 'moroso' },
        { id: 'b', domicilio_id: null, operacion: 'tarjeta_crear', estado: 'error', ultimo_error: 'x' },
      ],
      count: 2,
    })
    const r = await listTareasAbiertas(fakeSupabase({ sincronizaciones_abiertas: tareas }) as never, 1, { consola: true })
    expect(r.filas.map((t) => t.ultimo_error)).toEqual([null, 'x'])
    const r2 = await listTareasAbiertas(fakeSupabase({ sincronizaciones_abiertas: tareas }) as never, 1)
    expect(r2.filas.map((t) => t.ultimo_error)).toEqual(['moroso', 'x'])
  })
})

describe('resumenSincronizacion', () => {
  test('cuenta por estado y última ok', async () => {
    const q = [
      fakeQuery({ count: 3 }),
      fakeQuery({ count: 2 }),
      fakeQuery({ data: [{ updated_at: '2026-11-01T00:00:00Z' }] }),
    ]
    const sb = fakeSupabase({ sincronizaciones_acceso: q }) as never
    expect(await resumenSincronizacion(sb, 1)).toEqual({ pendientes: 3, errores: 2, ultimaOk: '2026-11-01T00:00:00Z' })
    expect(callsOf(q[0], 'eq')[0].args).toEqual(['estado', 'pendiente'])
    expect(callsOf(q[1], 'eq')[0].args).toEqual(['estado', 'error'])
    expect(callsOf(q[0], 'select')[0].args).toEqual(['id', { count: 'exact', head: true }])
    expect(callsOf(q[2], 'limit')[0].args).toEqual([1])
  })

  test('sin datos', async () => {
    const sb = fakeSupabase({ sincronizaciones_acceso: fakeQuery({ data: [] }) }) as never
    expect(await resumenSincronizacion(sb, null)).toEqual({ pendientes: 0, errores: 0, ultimaOk: null })
  })
})
