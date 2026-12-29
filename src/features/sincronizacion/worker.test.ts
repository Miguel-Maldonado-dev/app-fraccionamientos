// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fake-db'
import { tarea } from './test-helpers'

const mocks = vi.hoisted(() => ({ client: null as unknown }))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => mocks.client }))
vi.mock('@/lib/access-core', async () => ({
  ...(await vi.importActual<typeof import('@/lib/access-core/errores')>('@/lib/access-core/errores')),
  ...(await import('./test-helpers')).apiFalsa(),
}))

import * as api from '@/lib/access-core'
import { AccessCoreError, AccessCoreNoConfigurado } from '@/lib/access-core'
import { procesarSincronizaciones } from './worker'
import type { Tarea } from './tipos'

const ahora = new Date('2026-11-11T12:00:00.000Z')
const crearTarjeta = vi.mocked(api.crearTarjeta)

const rpcLease = () =>
  vi.fn(async (...a: unknown[]) => ({ data: a[0] === 'adquirir_sincronizacion' ? true : null, error: null }))

function montar(tareas: Tarea[], over: Record<string, Record<string, unknown>[]> = {}, rpc = rpcLease()) {
  const db = fakeDb({
    fraccionamientos: [{ id: 7, instalacion_id: 'inst-1' }],
    domicilios: [{ id: 1, fraccionamiento_id: 7, titular_id: 'h1', perfil_asignado_id: null }],
    tarjetas_acceso: [
      { id: 10, domicilio_id: 1, numero: '111', descripcion: null, tarjeta_id: null },
      { id: 11, domicilio_id: 1, numero: '222', descripcion: null, tarjeta_id: null },
    ],
    domicilio_concepto: [{ domicilio_id: 1, concepto_id: 5 }],
    concepto_pago_acceso: [{ concepto_pago_id: 5, medios: ['tarjeta', 'control', 'pin'] }],
    sincronizaciones_acceso: tareas,
    ...over,
  }, rpc)
  mocks.client = db.client
  return db
}

const fila = (db: ReturnType<typeof montar>, id: string) =>
  db.tablas.sincronizaciones_acceso.find((t) => t.id === id) as Tarea
const crearDomOk = () => tarea({ entidad: 'domicilio', operacion: 'crear', estado: 'ok' })
const pines = (n: number) => Array.from({ length: n }, () => tarea({ entidad: 'pin', operacion: 'fijar' }))
const crearTj = (entidadId: number, over: Partial<Tarea> = {}) =>
  tarea({ entidad: 'tarjeta', operacion: 'crear', entidad_id: entidadId, ...over })

beforeEach(() => {
  vi.clearAllMocks()
  crearTarjeta.mockImplementation(async () => ({ id: 'tj-nueva' }))
})

describe('procesarSincronizaciones', () => {
  it('toma el lease antes de leer las tareas y lo libera al terminar', async () => {
    const db = montar([crearDomOk(), crearTj(10)])
    await procesarSincronizaciones({ ahora })
    const llamadas = db.client.rpc.mock.calls.filter(([n]) => n !== 'medios_domicilio')
    expect(llamadas.map(([n]) => n)).toEqual(['adquirir_sincronizacion', 'liberar_sincronizacion'])
    const adquirir = llamadas[0][1] as { p_fraccionamiento_id: number; p_token: string }
    expect(adquirir.p_fraccionamiento_id).toBe(7)
    expect(adquirir.p_token).toMatch(/^[0-9a-f-]{36}$/)
    expect(llamadas[1][1]).toEqual(adquirir)
    const iLectura = db.client.from.mock.calls.findIndex(([t]) => t === 'sincronizaciones_acceso')
    expect(db.client.rpc.mock.invocationCallOrder[0]).toBeLessThan(db.client.from.mock.invocationCallOrder[iLectura])
  })

  it('procesa en otra pasada las tareas que llegaron mientras tenía el lease', async () => {
    const primera = crearTj(10)
    const nueva = crearTj(11, { created_at: '2099-01-01T00:00:00.000Z' })
    const db = montar([crearDomOk(), primera])
    // Mientras procesa la primera, la carga masiva encola otra (su disparo se omitió por el lease).
    crearTarjeta.mockImplementationOnce(async () => {
      db.tablas.sincronizaciones_acceso.push(nueva)
      return { id: 'tj-1' }
    })
    const r = await procesarSincronizaciones({ ahora })
    expect(fila(db, primera.id).estado).toBe('ok')
    expect(fila(db, nueva.id).estado).toBe('ok')
    expect(r.procesadas).toBe(2)
    expect(db.client.rpc.mock.calls.map(([n]) => n).filter((n) => n !== 'medios_domicilio')).toEqual([
      'adquirir_sincronizacion',
      'liberar_sincronizacion',
      'adquirir_sincronizacion',
      'liberar_sincronizacion',
    ])
  })

  it('como máximo 5 pasadas aunque una tarea nueva siga pendiente', async () => {
    // Tarea nueva de un domicilio sin titular: sigue pendiente en cada revisión.
    const bloqueada = crearTj(10, { domicilio_id: 2, created_at: '2099-01-01T00:00:00.000Z' })
    const db = montar([bloqueada], { domicilios: [{ id: 2, fraccionamiento_id: 7, titular_id: null }] })
    await procesarSincronizaciones({ ahora })
    expect(db.client.rpc.mock.calls.filter(([x]) => x === 'adquirir_sincronizacion')).toHaveLength(5)
    expect(fila(db, bloqueada.id).estado).toBe('pendiente')
  })

  it('sin el lease omite el fraccionamiento sin procesar ni liberar', async () => {
    const rpc = vi.fn(async () => ({ data: false, error: null }))
    const tj = crearTj(10)
    const db = montar([crearDomOk(), tj], {}, rpc)
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 0, fallidas: 0, detenidoPor429: false, omitidos: 1 })
    expect(crearTarjeta).not.toHaveBeenCalled()
    expect(fila(db, tj.id)).toEqual(tj)
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it('libera el lease aunque la corrida lance', async () => {
    const db = montar([crearTj(10)])
    const original = db.client.from.getMockImplementation()!
    db.client.from.mockImplementation((t: string) => {
      if (t === 'sincronizaciones_acceso') throw new Error('boom')
      return original(t)
    })
    await expect(procesarSincronizaciones({ ahora })).rejects.toThrow('boom')
    expect(db.client.rpc).toHaveBeenLastCalledWith('liberar_sincronizacion', expect.objectContaining({ p_fraccionamiento_id: 7 }))
  })

  it('libera el lease cuando un 429 detiene la corrida', async () => {
    crearTarjeta.mockRejectedValueOnce(new AccessCoreError(429, 'rate_limited', 'Demasiadas', 30))
    const db = montar([crearDomOk(), crearTj(10)])
    await procesarSincronizaciones({ ahora })
    expect(db.client.rpc).toHaveBeenLastCalledWith('liberar_sincronizacion', expect.objectContaining({ p_fraccionamiento_id: 7 }))
  })

  it('renueva el lease con el mismo token cada 10 llamadas individuales', async () => {
    const db = montar([crearDomOk(), ...pines(21)], { pines_acceso: [{ domicilio_id: 1, pin: '1234' }] })
    expect((await procesarSincronizaciones({ ahora })).procesadas).toBe(21)
    const adquirir = db.client.rpc.mock.calls.filter(([n]) => n === 'adquirir_sincronizacion')
    expect(adquirir).toHaveLength(3)
    expect(new Set(adquirir.map(([, a]) => (a as { p_token: string }).p_token)).size).toBe(1)
  })

  it('si pierde el lease al renovar deja de procesar y lo libera', async () => {
    let n = 0
    const rpc = vi.fn(async (...a: unknown[]) => ({
      data: a[0] === 'adquirir_sincronizacion' ? ++n === 1 : null,
      error: null,
    }))
    montar([crearDomOk(), ...pines(12)], { pines_acceso: [{ domicilio_id: 1, pin: '1234' }] }, rpc)
    expect((await procesarSincronizaciones({ ahora })).procesadas).toBe(10)
    expect(rpc).toHaveBeenLastCalledWith('liberar_sincronizacion', expect.anything())
  })

  it('omite los fraccionamientos sin instalación', async () => {
    const db = montar([crearDomOk(), crearTj(10)], { fraccionamientos: [{ id: 7, instalacion_id: null }] })
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 0, fallidas: 0, detenidoPor429: false, omitidos: 0 })
    expect(db.client.rpc).not.toHaveBeenCalled()
  })

  it('filtra por fraccionamiento', async () => {
    const db = montar([], {
      fraccionamientos: [
        { id: 7, instalacion_id: 'inst-1' },
        { id: 8, instalacion_id: 'inst-2' },
      ],
    })
    await procesarSincronizaciones({ fraccionamientoId: 8, ahora })
    expect(db.client.rpc).toHaveBeenCalledTimes(2)
    expect(db.client.rpc).toHaveBeenCalledWith('adquirir_sincronizacion', expect.objectContaining({ p_fraccionamiento_id: 8 }))
  })

  it('una tarjeta espera al domicilio crear pendiente sin sumar intento', async () => {
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', proximo_intento_at: '2026-11-11T13:00:00.000Z' })
    const tj = crearTj(10)
    const db = montar([crear, tj], { domicilios: [{ id: 1, fraccionamiento_id: 7, titular_id: null }] })
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 0, fallidas: 0, detenidoPor429: false, omitidos: 0 })
    expect(crearTarjeta).not.toHaveBeenCalled()
    expect(fila(db, tj.id)).toMatchObject({ estado: 'pendiente', intentos: 0 })
    expect(db.ops.filter((o) => o.tabla === 'sincronizaciones_acceso')).toHaveLength(0)
  })

  it('una tarjeta espera mientras el domicilio crear no esté en ok aunque haya titular', async () => {
    const tj = crearTj(10)
    const db = montar([tarea({ entidad: 'domicilio', operacion: 'crear', estado: 'error' }), tj])
    await procesarSincronizaciones({ ahora })
    expect(crearTarjeta).not.toHaveBeenCalled()
    expect(fila(db, tj.id)).toEqual(tj)
  })

  it('con el domicilio crear en ok procesa la tarjeta y guarda tarjeta_id', async () => {
    const tj = crearTj(10)
    const db = montar([crearDomOk(), tj])
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 1, fallidas: 0, detenidoPor429: false, omitidos: 0 })
    expect(db.tablas.tarjetas_acceso[0].tarjeta_id).toBe('tj-nueva')
    expect(fila(db, tj.id)).toMatchObject({ estado: 'ok', updated_at: ahora.toISOString() })
  })

  it('en la misma corrida crea el domicilio y luego su tarjeta', async () => {
    vi.mocked(api.crearTitular).mockResolvedValueOnce({ id: 'h-nuevo' })
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', carga: { kind: 'domicilio', name: 'A', address: 'A', notes: '' } })
    const tj = crearTj(10)
    const db = montar([crear, tj], { domicilios: [{ id: 1, fraccionamiento_id: 7, titular_id: null }] })
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 2, fallidas: 0, detenidoPor429: false, omitidos: 0 })
    expect(db.tablas.domicilios[0].titular_id).toBe('h-nuevo')
    expect(crearTarjeta).toHaveBeenCalledWith('inst-1', { card_code: 111, holder_id: 'h-nuevo', description: '' }, tj.id)
  })

  it('una tarjeta encolada en el mismo insert que su domicilio crear (mismo created_at) no lo atora', async () => {
    vi.mocked(api.crearTitular).mockResolvedValueOnce({ id: 'h-nuevo' })
    const mismo = '2026-11-11T10:00:00.000Z'
    const tj = { ...crearTj(10), created_at: mismo }
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', created_at: mismo, carga: { kind: 'domicilio', name: 'A', address: 'A', notes: '' } })
    const db = montar([tj, crear], { domicilios: [{ id: 1, fraccionamiento_id: 7, titular_id: null }] })
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 2, fallidas: 0, detenidoPor429: false, omitidos: 0 })
    expect(db.tablas.domicilios[0].titular_id).toBe('h-nuevo')
    expect(crearTarjeta).toHaveBeenCalledWith('inst-1', { card_code: 111, holder_id: 'h-nuevo', description: '' }, tj.id)
  })

  it('salta las tareas de un domicilio sin titular aunque no haya domicilio crear', async () => {
    const tj = crearTj(10)
    const db = montar([tj], { domicilios: [{ id: 1, fraccionamiento_id: 7, titular_id: null }] })
    await procesarSincronizaciones({ ahora })
    expect(crearTarjeta).not.toHaveBeenCalled()
    expect(fila(db, tj.id).intentos).toBe(0)
  })

  it('domicilio borrar se procesa aunque el domicilio ya no exista; sus otras tareas quedan omitidas', async () => {
    const tj = crearTj(10)
    const borrar = tarea({ entidad: 'domicilio', operacion: 'borrar', entidad_id: 1, carga: { titular_id: 'h1' } })
    const db = montar([tj, borrar], { domicilios: [] })
    const r = await procesarSincronizaciones({ ahora })
    expect(api.borrarTitular).toHaveBeenCalledWith('inst-1', 'h1', borrar.id)
    expect(crearTarjeta).not.toHaveBeenCalled()
    expect(fila(db, borrar.id).estado).toBe('ok')
    expect(fila(db, tj.id)).toMatchObject({ estado: 'ok', ultimo_error: 'Omitida: el domicilio se eliminó', intentos: 0 })
    expect(r.procesadas).toBe(1)
  })

  it('telefono borrar se procesa aunque el domicilio ya no exista, antes del domicilio borrar', async () => {
    const tel = tarea({ entidad: 'telefono', operacion: 'borrar', entidad_id: 40, carga: { telefono_id: 'tel-1' } })
    const borrar = {
      ...tarea({ entidad: 'domicilio', operacion: 'borrar', entidad_id: 1, carga: { titular_id: 'h1' } }),
      created_at: new Date(Date.parse(tel.created_at) + 1).toISOString(),
    }
    const db = montar([tel, borrar], { domicilios: [] })
    await procesarSincronizaciones({ ahora })
    expect(fila(db, tel.id)).toMatchObject({ estado: 'ok', ultimo_error: null })
    expect(fila(db, borrar.id).estado).toBe('ok')
    expect(vi.mocked(api.borrarTelefono).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.borrarTitular).mock.invocationCallOrder[0],
    )
  })

  it('un domicilio crear pendiente de un domicilio eliminado queda omitido sin crear el titular', async () => {
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', carga: { name: 'x', address: 'x', notes: '' } })
    const db = montar([crear], { domicilios: [] })
    await procesarSincronizaciones({ ahora })
    expect(api.crearTitular).not.toHaveBeenCalled()
    expect(fila(db, crear.id)).toMatchObject({ estado: 'ok', ultimo_error: 'Omitida: el domicilio se eliminó', intentos: 0 })
  })

  it('una tarjeta con 409 pasa a error y otra del mismo domicilio sí se procesa', async () => {
    const a = crearTj(10)
    const b = crearTj(11)
    vi.mocked(api.loteTarjetas).mockResolvedValueOnce({
      revision: 1,
      results: [
        { ref: a.id, ok: false, status: 409, code: 'conflict', message: 'La tarjeta ya existe' },
        { ref: b.id, ok: true, id: 'tj-b' },
      ],
    })
    const db = montar([crearDomOk(), a, b])
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 1, fallidas: 1, detenidoPor429: false, omitidos: 0 })
    expect(fila(db, a.id)).toMatchObject({ estado: 'error', intentos: 1, ultimo_error: 'La tarjeta ya existe' })
    expect(fila(db, b.id).estado).toBe('ok')
  })

  it('al terminar bien borra el error de un intento anterior', async () => {
    const tj = { ...crearTj(10), intentos: 1, ultimo_error: 'Sin red' }
    const db = montar([crearDomOk(), tj])
    await procesarSincronizaciones({ ahora })
    expect(fila(db, tj.id)).toMatchObject({ estado: 'ok', intentos: 1, ultimo_error: null })
  })

  it('con la red caída queda pendiente y aplica la escalera', async () => {
    crearTarjeta.mockRejectedValueOnce(new AccessCoreError(0, 'network_error', 'Sin red'))
    const tj = crearTj(10)
    const db = montar([crearDomOk(), tj])
    await procesarSincronizaciones({ ahora })
    expect(fila(db, tj.id)).toMatchObject({
      estado: 'pendiente',
      intentos: 1,
      ultimo_error: 'Sin red',
      proximo_intento_at: '2026-11-11T12:01:00.000Z',
    })
  })

  it('tras 20 intentos pasa a error', async () => {
    crearTarjeta.mockRejectedValueOnce(new AccessCoreError(0, 'network_error', 'Sin red'))
    const tj = crearTj(10, { intentos: 19 })
    const db = montar([crearDomOk(), tj])
    await procesarSincronizaciones({ ahora })
    expect(fila(db, tj.id)).toMatchObject({ estado: 'error', intentos: 20 })
  })

  it('con 429 detiene la corrida y respeta Retry-After', async () => {
    crearTarjeta.mockRejectedValueOnce(new AccessCoreError(429, 'rate_limited', 'Demasiadas', 30))
    const a = crearTj(10)
    const b = pines(1)[0]
    const db = montar([crearDomOk(), a, b], { pines_acceso: [{ domicilio_id: 1, pin: '1234' }] })
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 0, fallidas: 0, detenidoPor429: true, omitidos: 0 })
    expect(crearTarjeta).toHaveBeenCalledTimes(1)
    expect(api.fijarPin).not.toHaveBeenCalled()
    expect(fila(db, a.id)).toMatchObject({ estado: 'pendiente', intentos: 0, proximo_intento_at: '2026-11-11T12:00:30.000Z' })
    expect(fila(db, b.id)).toEqual(b)
  })

  it('sin configuración detiene la corrida sin tocar tareas y avisa una vez', async () => {
    const consola = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.mocked(api.loteTarjetas).mockRejectedValueOnce(new AccessCoreNoConfigurado())
    const a = crearTj(10)
    const b = crearTj(11)
    const db = montar([crearDomOk(), a, b])
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 0, fallidas: 0, detenidoPor429: false, omitidos: 0, noConfigurado: true })
    expect(fila(db, a.id)).toEqual(a)
    expect(fila(db, b.id)).toEqual(b)
    expect(consola).toHaveBeenCalledTimes(1)
    consola.mockRestore()
  })

  it('si la instalación cambió tras tomar el lease, omite el fraccionamiento y libera', async () => {
    const tj = crearTj(10)
    const db = montar([crearDomOk(), tj])
    const rpc = db.client.rpc.getMockImplementation()!
    db.client.rpc.mockImplementation(async (n: string, a: unknown) => {
      if (n === 'adquirir_sincronizacion') db.tablas.fraccionamientos[0].instalacion_id = 'inst-2'
      return rpc(n, a)
    })
    expect(await procesarSincronizaciones({ ahora })).toEqual({ procesadas: 0, fallidas: 0, detenidoPor429: false, omitidos: 1 })
    expect(crearTarjeta).not.toHaveBeenCalled()
    expect(fila(db, tj.id)).toEqual(tj)
    expect(db.client.rpc.mock.calls.map(([n]) => n)).toEqual(['adquirir_sincronizacion', 'liberar_sincronizacion'])
  })

  it('si la instalación quedó en null tras tomar el lease, omite el fraccionamiento', async () => {
    const tj = crearTj(10)
    const db = montar([crearDomOk(), tj])
    const rpc = db.client.rpc.getMockImplementation()!
    db.client.rpc.mockImplementation(async (n: string, a: unknown) => {
      if (n === 'adquirir_sincronizacion') db.tablas.fraccionamientos[0].instalacion_id = null
      return rpc(n, a)
    })
    await procesarSincronizaciones({ ahora })
    expect(crearTarjeta).not.toHaveBeenCalled()
  })

  it('las tareas bloqueadas no agotan el límite: procesa una más nueva de otro domicilio', async () => {
    const bloqueada = crearTj(10, { created_at: '2026-11-11T09:00:00.000Z' })
    const otra = tarea({ entidad: 'tarjeta', operacion: 'crear', domicilio_id: 2, entidad_id: 30, created_at: '2026-11-11T09:30:00.000Z' })
    const db = montar(
      [tarea({ entidad: 'domicilio', operacion: 'crear', estado: 'error' }), bloqueada, otra],
      {
        domicilios: [
          { id: 1, fraccionamiento_id: 7, titular_id: null },
          { id: 2, fraccionamiento_id: 7, titular_id: 'h2' },
        ],
        tarjetas_acceso: [{ id: 30, domicilio_id: 2, numero: '333', descripcion: null, tarjeta_id: null }],
      },
    )
    expect((await procesarSincronizaciones({ ahora, limite: 1 })).procesadas).toBe(1)
    expect(fila(db, otra.id).estado).toBe('ok')
    expect(fila(db, bloqueada.id)).toEqual(bloqueada)
  })

  it('lee como máximo 10 × limite filas por fraccionamiento', async () => {
    const bloqueadas = Array.from({ length: 25 }, () => crearTj(10))
    const db = montar([tarea({ entidad: 'domicilio', operacion: 'crear', estado: 'error' }), ...bloqueadas])
    const limit = vi.fn()
    const original = db.client.from.getMockImplementation()!
    db.client.from.mockImplementation((t: string) => {
      const b = original(t)
      if (t !== 'sincronizaciones_acceso') return b
      const orig = b.limit
      return Object.assign(b, { limit: (n: number) => (limit(n), orig(n)) })
    })
    await procesarSincronizaciones({ ahora, limite: 2 })
    expect(limit).toHaveBeenCalledWith(20)
  })

  it('respeta el límite y el orden por created_at', async () => {
    const tardia = tarea({ entidad: 'pin', operacion: 'quitar', created_at: '2026-11-11T09:59:00.000Z' })
    const temprana = tarea({ entidad: 'pin', operacion: 'fijar', created_at: '2026-11-11T09:58:00.000Z' })
    const db = montar([crearDomOk(), tardia, temprana], { pines_acceso: [{ domicilio_id: 1, pin: '1234' }] })
    await procesarSincronizaciones({ ahora, limite: 1 })
    expect(fila(db, temprana.id).estado).toBe('ok')
    expect(fila(db, tardia.id).estado).toBe('pendiente')
  })
})

const loteOk = (prefijo: string) => async (_: string, items: { ref: string }[]) => ({
  revision: 1,
  results: items.map((i) => ({ ref: i.ref, ok: true as const, id: `${prefijo}-${i.ref}` })),
})

/** `n` domicilios con titular, cada uno con una tarjeta (id 100+i) y su tarea `tarjeta:crear`. */
function variasTarjetas(n: number) {
  const ids = Array.from({ length: n }, (_, i) => i + 1)
  const tareas = ids.map((d) => tarea({ entidad: 'tarjeta', operacion: 'crear', domicilio_id: d, entidad_id: 100 + d, created_at: `2026-11-11T10:${String(Math.floor(d / 60)).padStart(2, '0')}:${String(d % 60).padStart(2, '0')}.000Z` }))
  const db = montar(tareas, {
    domicilios: ids.map((d) => ({ id: d, fraccionamiento_id: 7, titular_id: `h${d}`, perfil_asignado_id: null })),
    tarjetas_acceso: ids.map((d) => ({ id: 100 + d, domicilio_id: d, numero: String(d), descripcion: null, tarjeta_id: null })),
    domicilio_concepto: ids.map((d) => ({ domicilio_id: d, concepto_id: 5 })),
  })
  return { db, tareas: [...tareas] } // copia: `montar` comparte el arreglo con la tabla falsa
}

describe('procesarSincronizaciones por lotes', () => {
  const loteTarjetas = vi.mocked(api.loteTarjetas)
  const loteTitulares = vi.mocked(api.loteTitulares)

  beforeEach(() => {
    loteTarjetas.mockImplementation(loteOk('tj') as never)
    loteTitulares.mockImplementation(loteOk('h') as never)
  })

  it('3 tarjeta:crear de domicilios distintos van en un solo lote', async () => {
    const { db, tareas } = variasTarjetas(3)
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 3, fallidas: 0 })
    expect(loteTarjetas).toHaveBeenCalledTimes(1)
    expect(loteTarjetas.mock.calls[0][1]).toHaveLength(3)
    expect(crearTarjeta).not.toHaveBeenCalled()
    for (const t of tareas) expect(fila(db, t.id).estado).toBe('ok')
    expect(db.tablas.tarjetas_acceso.map((t) => t.tarjeta_id)).toEqual(tareas.map((t) => `tj-${t.id}`))
  })

  it('una sola tarjeta:crear usa el endpoint individual', async () => {
    variasTarjetas(1)
    await procesarSincronizaciones({ ahora })
    expect(crearTarjeta).toHaveBeenCalledTimes(1)
    expect(loteTarjetas).not.toHaveBeenCalled()
  })

  it('un resultado 409 queda en error y el otro en ok; la corrida sigue', async () => {
    const { db, tareas } = variasTarjetas(2)
    loteTarjetas.mockResolvedValueOnce({
      revision: 1,
      results: [
        { ref: tareas[0].id, ok: false, status: 409, code: 'conflict', message: 'La tarjeta ya existe' },
        { ref: tareas[1].id, ok: true, id: 'tj-b' },
      ],
    })
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 1, fallidas: 1, detenidoPor429: false })
    expect(fila(db, tareas[0].id)).toMatchObject({ estado: 'error', intentos: 1, ultimo_error: 'La tarjeta ya existe' })
    expect(fila(db, tareas[1].id).estado).toBe('ok')
  })

  it('un 429 en un elemento reprograma solo esa tarea y no detiene la corrida', async () => {
    const { db, tareas } = variasTarjetas(2)
    loteTarjetas.mockResolvedValueOnce({
      revision: 1,
      results: [
        { ref: tareas[0].id, ok: false, status: 429, code: 'rate_limited', message: 'Demasiadas' },
        { ref: tareas[1].id, ok: true, id: 'tj-b' },
      ],
    })
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 1, fallidas: 0, detenidoPor429: false })
    expect(fila(db, tareas[0].id)).toMatchObject({ estado: 'pendiente', intentos: 0, proximo_intento_at: '2026-11-11T12:01:00.000Z' })
    expect(fila(db, tareas[1].id).estado).toBe('ok')
  })

  it('un 429 batch_in_progress del lote reprograma todas a +30 s y detiene la corrida', async () => {
    const { db, tareas } = variasTarjetas(3)
    loteTarjetas.mockRejectedValueOnce(new AccessCoreError(429, 'batch_in_progress', 'Lote en curso', 30))
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 0, fallidas: 0, detenidoPor429: true })
    for (const t of tareas) {
      expect(fila(db, t.id)).toMatchObject({ estado: 'pendiente', intentos: 0, proximo_intento_at: '2026-11-11T12:00:30.000Z' })
    }
  })

  it('un error de red del lote cuenta un intento en cada tarea y aplica la escalera', async () => {
    const { db, tareas } = variasTarjetas(2)
    loteTarjetas.mockRejectedValueOnce(new AccessCoreError(0, 'network_error', 'Sin red'))
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 0, fallidas: 2 })
    for (const t of tareas) {
      expect(fila(db, t.id)).toMatchObject({ estado: 'pendiente', intentos: 1, ultimo_error: 'Sin red', proximo_intento_at: '2026-11-11T12:01:00.000Z' })
    }
  })

  it('250 tarjetas van en 2 lotes (200 + 50) y cuentan 2 llamadas', async () => {
    variasTarjetas(250)
    expect((await procesarSincronizaciones({ ahora, limite: 200 })).procesadas).toBe(250)
    expect(loteTarjetas.mock.calls.map(([, items]) => items.length)).toEqual([200, 50])
  })

  it('con limite 1 y dos grupos solo envía el primero', async () => {
    const borrar = (d: number) => tarea({ entidad: 'domicilio', operacion: 'borrar', domicilio_id: d, entidad_id: d, carga: { titular_id: `h${d}` }, created_at: '2026-11-11T09:00:00.000Z' })
    const b = [borrar(1), borrar(2)]
    const { db, tareas } = variasTarjetas(2)
    db.tablas.sincronizaciones_acceso.unshift(...b)
    loteTitulares.mockImplementation(loteOk('x') as never)
    await procesarSincronizaciones({ ahora, limite: 1 })
    expect(loteTitulares).toHaveBeenCalledTimes(1)
    expect(loteTarjetas).not.toHaveBeenCalled()
    for (const t of tareas) expect(fila(db, t.id).estado).toBe('pendiente')
  })

  it('crea los titulares por lote y después las tarjetas con el holder_id nuevo', async () => {
    const { db, tareas } = variasTarjetas(2)
    for (const d of db.tablas.domicilios) d.titular_id = null
    const crear = [1, 2].map((d) => tarea({ entidad: 'domicilio', operacion: 'crear', domicilio_id: d, created_at: '2026-11-11T09:00:00.000Z', carga: { name: 'x', address: 'x', notes: '' } }))
    db.tablas.sincronizaciones_acceso.unshift(...crear)
    expect((await procesarSincronizaciones({ ahora })).procesadas).toBe(4)
    expect(loteTitulares.mock.invocationCallOrder[0]).toBeLessThan(loteTarjetas.mock.invocationCallOrder[0])
    const items = loteTarjetas.mock.calls[0][1] as { data: { holder_id: string } }[]
    expect(items.map((i) => i.data.holder_id)).toEqual(crear.map((c) => `h-${c.id}`))
    for (const t of tareas) expect(fila(db, t.id).estado).toBe('ok')
  })

  it('una respuesta de lote sin results falla cada tarea del lote sin abortar la corrida', async () => {
    const { db, tareas } = variasTarjetas(2)
    loteTarjetas.mockResolvedValueOnce({ revision: 1 } as never)
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 0, fallidas: 2 })
    for (const t of tareas) {
      expect(fila(db, t.id)).toMatchObject({ estado: 'pendiente', intentos: 1, ultimo_error: 'Respuesta de lote inválida', proximo_intento_at: '2026-11-11T12:01:00.000Z' })
    }
  })

  it('una tarea excluida al ejecutar retiene las posteriores de su domicilio hasta la siguiente vuelta', async () => {
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', created_at: '2026-11-11T09:00:00.000Z', carga: { name: 'x', address: 'x', notes: '' } })
    const editar = tarea({ entidad: 'domicilio', operacion: 'actualizar', created_at: '2026-11-11T09:00:01.000Z', carga: { name: 'y', address: 'y', notes: '' } })
    const tj = crearTj(10, { created_at: '2026-11-11T09:00:02.000Z' })
    const db = montar([crear, editar, tj], {
      domicilios: [{ id: 1, fraccionamiento_id: 7, titular_id: null, perfil_asignado_id: null }],
    })
    expect((await procesarSincronizaciones({ ahora })).procesadas).toBe(3)
    const orden = [api.crearTitular, api.editarTitular, api.crearTarjeta].map((f) => vi.mocked(f).mock.invocationCallOrder[0])
    expect(orden).toEqual([...orden].sort((a, b) => a - b))
    for (const t of [crear, editar, tj]) expect(fila(db, t.id).estado).toBe('ok')
  })

  it('un pin:fijar anterior a un domicilio:borrar se envía primero', async () => {
    const pin = tarea({ entidad: 'pin', operacion: 'fijar', created_at: '2026-11-11T09:00:00.000Z' })
    const borrar = tarea({ entidad: 'domicilio', operacion: 'borrar', entidad_id: 1, carga: { titular_id: 'h1' }, created_at: '2026-11-11T09:00:01.000Z' })
    const db = montar([pin, borrar], { pines_acceso: [{ domicilio_id: 1, pin: '1234' }] })
    expect((await procesarSincronizaciones({ ahora })).procesadas).toBe(2)
    expect(vi.mocked(api.fijarPin).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(api.borrarTitular).mock.invocationCallOrder[0])
    expect(fila(db, borrar.id).estado).toBe('ok')
  })

  it('3 telefono:crear van en un solo lote por phones/batch', async () => {
    const loteTelefonos = vi.mocked(api.loteTelefonos)
    loteTelefonos.mockImplementation(loteOk('tel') as never)
    const tareas = [40, 41, 42].map((id) => tarea({ entidad: 'telefono', operacion: 'crear', entidad_id: id }))
    const db = montar([...tareas], {
      concepto_pago_acceso: [{ concepto_pago_id: 5, medios: ['telefono'] }],
      telefonos_acceso: [40, 41, 42].map((id) => ({ id, domicilio_id: 1, telefono: `81100000${id}`, residente_id: null, telefono_id: null })),
    })
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 3, fallidas: 0 })
    expect(loteTelefonos).toHaveBeenCalledTimes(1)
    expect(loteTelefonos.mock.calls[0][1]).toHaveLength(3)
    expect(api.crearTelefono).not.toHaveBeenCalled()
    expect(db.tablas.telefonos_acceso.map((t) => t.telefono_id)).toEqual(tareas.map((t) => `tel-${t.id}`))
  })

  it('un solo telefono:crear usa el endpoint individual', async () => {
    const t = tarea({ entidad: 'telefono', operacion: 'crear', entidad_id: 40 })
    const db = montar([t], {
      concepto_pago_acceso: [{ concepto_pago_id: 5, medios: ['telefono'] }],
      telefonos_acceso: [{ id: 40, domicilio_id: 1, telefono: '8112345678', residente_id: null, telefono_id: null }],
    })
    await procesarSincronizaciones({ ahora })
    expect(api.crearTelefono).toHaveBeenCalledTimes(1)
    expect(api.loteTelefonos).not.toHaveBeenCalled()
    expect(fila(db, t.id).estado).toBe('ok')
  })

  it('un 409 de teléfono queda en error sin reintento y no bloquea la tarjeta del mismo domicilio', async () => {
    const tel = tarea({ entidad: 'telefono', operacion: 'crear', entidad_id: 40 })
    const tj = crearTj(10)
    vi.mocked(api.crearTelefono).mockRejectedValueOnce(new AccessCoreError(409, 'conflict', 'El número ya existe'))
    const db = montar([tel, tj], {
      concepto_pago_acceso: [{ concepto_pago_id: 5, medios: ['tarjeta', 'telefono'] }],
      telefonos_acceso: [{ id: 40, domicilio_id: 1, telefono: '8112345678', residente_id: null, telefono_id: null }],
    })
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 1, fallidas: 1 })
    expect(fila(db, tel.id)).toMatchObject({ estado: 'error', intentos: 1, ultimo_error: 'El número ya existe' })
    expect(fila(db, tj.id).estado).toBe('ok')
  })

  it('en el camino por lote compensa el teléfono cuya fila se borró', async () => {
    const tareas = [40, 41].map((id) => tarea({ entidad: 'telefono', operacion: 'crear', entidad_id: id }))
    const db = montar([...tareas], {
      concepto_pago_acceso: [{ concepto_pago_id: 5, medios: ['telefono'] }],
      telefonos_acceso: [40, 41].map((id) => ({ id, domicilio_id: 1, telefono: `81100000${id}`, residente_id: null, telefono_id: null })),
    })
    vi.mocked(api.loteTelefonos).mockImplementationOnce((async (_: string, items: { ref: string }[]) => {
      db.tablas.telefonos_acceso = db.tablas.telefonos_acceso.filter((t) => t.id !== 40)
      return { revision: 1, results: items.map((i) => ({ ref: i.ref, ok: true, id: `tel-${i.ref}` })) }
    }) as never)
    expect(await procesarSincronizaciones({ ahora })).toMatchObject({ procesadas: 2, fallidas: 0 })
    expect(api.borrarTelefono).toHaveBeenCalledTimes(1)
    expect(api.borrarTelefono).toHaveBeenCalledWith('inst-1', `tel-${tareas[0].id}`, `${tareas[0].id}:compensar`)
  })
})
