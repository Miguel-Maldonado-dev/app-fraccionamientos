// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from '@/test/fake-db'
import { apiFalsa, tarea } from './test-helpers'

vi.mock('server-only', () => ({}))

import { ejecutar, type Contexto } from './operaciones'

const INST = 'inst-1'
let api: ReturnType<typeof apiFalsa>

beforeEach(() => {
  api = apiFalsa()
})

function contexto(tablas: Parameters<typeof fakeDb>[0], rpc?: Parameters<typeof fakeDb>[1]) {
  const db = fakeDb(tablas, rpc)
  const ctx: Contexto = { admin: db.client as never, instalacionId: INST, api: api as never }
  return { db, ctx }
}

/** Tipo de cuota del domicilio 1 con los medios permitidos. */
const permite = (...medios: string[]) => ({
  domicilio_concepto: [{ domicilio_id: 1, concepto_id: 5 }],
  concepto_pago_acceso: [{ concepto_pago_id: 5, medios }],
})

const domicilio = (over: Record<string, unknown> = {}) => ({ id: 1, fraccionamiento_id: 7, titular_id: 'h1', perfil_asignado_id: null, ...over })

describe('domicilio', () => {
  it('crear manda el titular y guarda titular_id', async () => {
    const { db, ctx } = contexto({ domicilios: [domicilio({ titular_id: null })] })
    const t = tarea({ carga: { kind: 'domicilio', name: 'LAGO 1', address: 'LAGO 1', notes: '' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.crearTitular).toHaveBeenCalledWith(INST, { kind: 'domicilio', name: 'LAGO 1', address: 'LAGO 1', notes: '' }, t.id)
    expect(db.tablas.domicilios[0].titular_id).toBe('h-nuevo')
  })

  it('crear no pisa un titular_id guardado mientras tanto', async () => {
    const { db, ctx } = contexto({ domicilios: [domicilio({ titular_id: null })] })
    api.crearTitular.mockImplementation(async () => {
      db.tablas.domicilios[0].titular_id = 'h-otro'
      return { id: 'h-nuevo' }
    })
    const t = tarea({ carga: { name: 'x', address: 'x', notes: '' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(db.tablas.domicilios[0].titular_id).toBe('h-otro')
    expect(api.borrarTitular).toHaveBeenCalledWith(INST, 'h-nuevo', `${t.id}:huerfano`)
  })

  it('crear borra el titular recién creado si el domicilio se eliminó mientras tanto', async () => {
    const { db, ctx } = contexto({ domicilios: [domicilio({ titular_id: null })] })
    api.crearTitular.mockImplementation(async () => {
      db.tablas.domicilios.length = 0
      return { id: 'h-nuevo' }
    })
    const t = tarea({ carga: { name: 'x', address: 'x', notes: '' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarTitular).toHaveBeenCalledWith(INST, 'h-nuevo', `${t.id}:huerfano`)
  })

  it('crear ignora el 404 al borrar el titular huérfano', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    const { db, ctx } = contexto({ domicilios: [domicilio({ titular_id: null })] })
    api.crearTitular.mockImplementation(async () => {
      db.tablas.domicilios.length = 0
      return { id: 'h-nuevo' }
    })
    api.borrarTitular.mockRejectedValue(new AccessCoreError(404, 'not_found', 'No existe'))
    expect(await ejecutar(ctx, tarea({ carga: { name: 'x', address: 'x', notes: '' } }))).toEqual({ ok: true })
  })

  it('crear guarda el titular sin borrar nada cuando el domicilio sigue', async () => {
    const { ctx } = contexto({ domicilios: [domicilio({ titular_id: null })] })
    expect(await ejecutar(ctx, tarea({ carga: { name: 'x', address: 'x', notes: '' } }))).toEqual({ ok: true })
    expect(api.borrarTitular).not.toHaveBeenCalled()
  })

  it('actualizar edita el titular', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()] })
    const t = tarea({ operacion: 'actualizar', carga: { kind: 'domicilio', name: 'LAGO 2', address: 'LAGO 2', notes: 'x' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.editarTitular).toHaveBeenCalledWith(INST, 'h1', { name: 'LAGO 2', address: 'LAGO 2', notes: 'x' }, t.id)
  })

  it('borrar borra el titular de la carga aunque el domicilio ya no exista', async () => {
    const { ctx } = contexto({ domicilios: [] })
    const t = tarea({ operacion: 'borrar', entidad_id: 1, carga: { titular_id: 'h7' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarTitular).toHaveBeenCalledWith(INST, 'h7', t.id)
  })

  it('borrar con 404 se da por hecho', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    api.borrarTitular.mockRejectedValue(new AccessCoreError(404, 'not_found', 'No existe'))
    const { ctx } = contexto({ domicilios: [] })
    expect(await ejecutar(ctx, tarea({ operacion: 'borrar', carga: { titular_id: 'h7' } }))).toEqual({ ok: true })
  })

  it('borrar devuelve otros errores de la API', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    api.borrarTitular.mockRejectedValue(new AccessCoreError(502, 'bad_gateway', 'Caído'))
    const { ctx } = contexto({ domicilios: [] })
    const r = await ejecutar(ctx, tarea({ operacion: 'borrar', carga: { titular_id: 'h7' } }))
    expect(!r.ok && r.error.message).toBe('Caído')
  })

  it('borrar sin titular en la carga no llama a la API', async () => {
    const { ctx } = contexto({ domicilios: [] })
    expect(await ejecutar(ctx, tarea({ operacion: 'borrar' }))).toEqual({ ok: true })
    expect(api.borrarTitular).not.toHaveBeenCalled()
  })

  describe('asignar', () => {
    const perfiles = [
      { id: 'P1', name: 'Residentes', holder_ids: ['h1', 'h9'] },
      { id: 'P2', name: 'Morosos', holder_ids: [] },
    ]

    it('quita del perfil viejo, agrega al deseado y guarda perfil_asignado_id', async () => {
      const rpc = vi.fn(async () => ({ data: 'P2', error: null }))
      const { db, ctx } = contexto({ domicilios: [domicilio()] }, rpc)
      api.listarPerfiles.mockResolvedValue(perfiles)
      const t = tarea({ operacion: 'asignar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(rpc).toHaveBeenCalledWith('perfil_deseado', { p_domicilio_id: 1 })
      expect(api.asignarTitulares).toHaveBeenCalledTimes(2)
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P1', ['h9'], `${t.id}:P1`)
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P2', ['h1'], `${t.id}:P2`)
      expect(db.tablas.domicilios[0].perfil_asignado_id).toBe('P2')
    })

    it('conserva al titular de vigilancia en su perfil aunque la lectura de perfiles no lo traiga', async () => {
      const rpc = vi.fn(async () => ({ data: 'P2', error: null }))
      const fracc = { id: 7, titular_vigilancia_id: 'tv', perfil_vigilancia_id: 'P1' }
      const { ctx } = contexto({ domicilios: [domicilio()], fraccionamientos: [fracc] }, rpc)
      api.listarPerfiles.mockResolvedValue(perfiles) // lectura vieja: P1 sin 'tv'
      const t = tarea({ operacion: 'asignar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P1', ['h9', 'tv'], `${t.id}:P1`)
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P2', ['h1'], `${t.id}:P2`)
    })

    it('el titular de vigilancia se conserva al agregar a su perfil', async () => {
      const rpc = vi.fn(async () => ({ data: 'P2', error: null }))
      const fracc = { id: 7, titular_vigilancia_id: 'tv', perfil_vigilancia_id: 'P2' }
      const { ctx } = contexto({ domicilios: [domicilio()], fraccionamientos: [fracc] }, rpc)
      api.listarPerfiles.mockResolvedValue(perfiles)
      const t = tarea({ operacion: 'asignar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P2', ['h1', 'tv'], `${t.id}:P2`)
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P1', ['h9'], `${t.id}:P1`)
    })

    it('si el deseado cambia mientras se procesa (ajuste puesto y quitado), lo reaplica', async () => {
      // 1.ª lectura: moroso (P2); al terminar ya se quitó el ajuste: al corriente (P1).
      const lecturas = ['P2', 'P1', 'P1']
      const rpc = vi.fn(async () => ({ data: lecturas.shift() ?? 'P1', error: null }))
      const { db, ctx } = contexto({ domicilios: [domicilio()] }, rpc)
      api.listarPerfiles
        .mockResolvedValueOnce(perfiles)
        .mockResolvedValueOnce([
          { id: 'P1', name: 'Residentes', holder_ids: ['h9'] },
          { id: 'P2', name: 'Morosos', holder_ids: ['h1'] },
        ])
      const t = tarea({ operacion: 'asignar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P1', ['h9', 'h1'], `${t.id}:P1:r2`)
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P2', [], `${t.id}:P2:r2`)
      expect(db.tablas.domicilios[0].perfil_asignado_id).toBe('P1')
    })

    it('con deseado nulo solo quita', async () => {
      const rpc = vi.fn(async () => ({ data: null, error: null }))
      const { db, ctx } = contexto({ domicilios: [domicilio({ perfil_asignado_id: 'P1' })] }, rpc)
      api.listarPerfiles.mockResolvedValue(perfiles)
      const t = tarea({ operacion: 'asignar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.asignarTitulares).toHaveBeenCalledTimes(1)
      expect(api.asignarTitulares).toHaveBeenCalledWith(INST, 'P1', ['h9'], `${t.id}:P1`)
      expect(db.tablas.domicilios[0].perfil_asignado_id).toBeNull()
    })

    it('si el perfil deseado ya no existe en access-core falla sin reintento y sin tocar perfiles', async () => {
      const { AccessCoreError } = await import('@/lib/access-core')
      const rpc = vi.fn(async () => ({ data: 'P-borrado', error: null }))
      const { db, ctx } = contexto({ domicilios: [domicilio({ perfil_asignado_id: 'P1' })] }, rpc)
      api.listarPerfiles.mockResolvedValue(perfiles)
      const r = await ejecutar(ctx, tarea({ operacion: 'asignar' }))
      expect(r.ok).toBe(false)
      expect(!r.ok && r.error.message).toBe('El permiso configurado ya no existe en access-core')
      expect(!r.ok && r.error instanceof AccessCoreError).toBe(false)
      expect(api.asignarTitulares).not.toHaveBeenCalled()
      expect(db.tablas.domicilios[0].perfil_asignado_id).toBe('P1')
    })

    it('si ya está en el deseado no lo vuelve a mandar', async () => {
      const rpc = vi.fn(async () => ({ data: 'P1', error: null }))
      const { ctx } = contexto({ domicilios: [domicilio()] }, rpc)
      api.listarPerfiles.mockResolvedValue(perfiles)
      expect(await ejecutar(ctx, tarea({ operacion: 'asignar' }))).toEqual({ ok: true })
      expect(api.asignarTitulares).not.toHaveBeenCalled()
    })
  })

  describe('reconciliar', () => {
    const base = (medios: string[]) => ({
      domicilios: [domicilio()],
      domicilio_concepto: [{ domicilio_id: 1, concepto_id: 5 }],
      concepto_pago_acceso: [{ concepto_pago_id: 5, medios }],
    })

    it('crea la tarjeta sin tarjeta_id cuando el medio está permitido', async () => {
      const { db, ctx } = contexto({
        ...base(['tarjeta']),
        tarjetas_acceso: [{ id: 10, domicilio_id: 1, numero: '12345', descripcion: null, tarjeta_id: null }],
      })
      const t = tarea({ operacion: 'reconciliar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.crearTarjeta).toHaveBeenCalledWith(INST, { card_code: 12345, holder_id: 'h1', description: '' }, `${t.id}:tarjeta:10:crear`)
      expect(db.tablas.tarjetas_acceso[0].tarjeta_id).toBe('tj-nueva')
    })

    it('no borra la tarjeta remota cuando el medio ya no está permitido (solo se oculta)', async () => {
      const { db, ctx } = contexto({
        ...base([]),
        tarjetas_acceso: [
          { id: 10, domicilio_id: 1, numero: '12345', descripcion: null, tarjeta_id: 'tj-1' },
          { id: 11, domicilio_id: 1, numero: '6789', descripcion: null, tarjeta_id: null },
        ],
      })
      expect(await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))).toEqual({ ok: true })
      expect(api.borrarTarjeta).not.toHaveBeenCalled()
      expect(api.crearTarjeta).not.toHaveBeenCalled()
      expect(db.tablas.tarjetas_acceso[0].tarjeta_id).toBe('tj-1')
    })

    it('sin tipo de cuota no crea ni borra nada', async () => {
      const { ctx } = contexto({
        domicilios: [domicilio()],
        tarjetas_acceso: [{ id: 10, domicilio_id: 1, numero: '1', descripcion: null, tarjeta_id: null }],
        pines_acceso: [{ domicilio_id: 1, pin: '4321' }],
      })
      expect(await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))).toEqual({ ok: true })
      expect(api.crearTarjeta).not.toHaveBeenCalled()
      expect(api.borrarTarjeta).not.toHaveBeenCalled()
      expect(api.fijarPin).not.toHaveBeenCalled()
      expect(api.quitarPin).not.toHaveBeenCalled()
    })

    it('no borra controles remotos cuando el medio ya no está permitido', async () => {
      const { db, ctx } = contexto({
        ...base([]),
        controles_acceso: [{ id: 20, domicilio_id: 1, control_id: 'c-1', descripcion: null, botones: [] }],
      })
      expect(await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))).toEqual({ ok: true })
      expect(api.borrarControl).not.toHaveBeenCalled()
      expect(db.tablas.controles_acceso[0].control_id).toBe('c-1')
    })

    it('crea los controles sin control_id cuando el medio está permitido', async () => {
      api.crearControl.mockResolvedValue({ id: 'c-nuevo', buttons: [{ id: 'b0', button: 0, rf_code: 1, outputs: {} }] })
      const { db, ctx } = contexto({
        ...base(['control']),
        fraccionamiento_botones: [{ fraccionamiento_id: 7, boton: 0, panel_id: 'pa', salida: 2 }],
        controles_acceso: [{ id: 20, domicilio_id: 1, control_id: null, descripcion: 'auto', botones: [{ boton: 0, rf_code: 1, boton_id: null }] }],
      })
      const t = tarea({ operacion: 'reconciliar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.crearControl).toHaveBeenCalledWith(
        INST,
        { holder_id: 'h1', description: 'auto', buttons: [{ id: null, button: 0, rf_code: 1, outputs: { pa: 2 } }] },
        `${t.id}:control:20:crear`,
      )
      expect(db.tablas.controles_acceso[0].control_id).toBe('c-nuevo')
    })

    it('crea los teléfonos sin telefono_id cuando el medio está permitido', async () => {
      const { db, ctx } = contexto({
        ...base(['telefono']),
        residentes: [{ id: 3, nombre: 'Ana' }],
        telefonos_acceso: [
          { id: 40, domicilio_id: 1, telefono: '8112345678', residente_id: 3, telefono_id: null },
          { id: 41, domicilio_id: 1, telefono: '8119999999', residente_id: null, telefono_id: 'tel-1' },
        ],
      })
      const t = tarea({ operacion: 'reconciliar' })
      expect(await ejecutar(ctx, t)).toEqual({ ok: true })
      expect(api.crearTelefono).toHaveBeenCalledTimes(1)
      expect(api.crearTelefono).toHaveBeenCalledWith(INST, { number: '8112345678', holder_id: 'h1', description: 'Ana' }, `${t.id}:telefono:40:crear`)
      expect(db.tablas.telefonos_acceso[0].telefono_id).toBe('tel-nuevo')
    })

    it('un 409 de teléfono no aborta: fija el PIN, crea los demás y termina con el error', async () => {
      const { AccessCoreError } = await import('@/lib/access-core')
      api.crearTelefono
        .mockRejectedValueOnce(new AccessCoreError(409, 'conflict', 'El número ya existe'))
        .mockResolvedValueOnce({ id: 'tel-2' })
      const { db, ctx } = contexto({
        ...base(['telefono', 'pin']),
        pines_acceso: [{ domicilio_id: 1, pin: '4321' }],
        telefonos_acceso: [
          { id: 40, domicilio_id: 1, telefono: '8110000001', residente_id: null, telefono_id: null },
          { id: 41, domicilio_id: 1, telefono: '8110000002', residente_id: null, telefono_id: null },
        ],
      })
      const r = await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))
      expect(r.ok).toBe(false)
      expect(!r.ok && r.error.message).toBe('El número ya existe')
      expect(!r.ok && r.error instanceof AccessCoreError && r.error.reintentable).toBe(false)
      expect(api.fijarPin).toHaveBeenCalledWith(INST, 'h1', '4321')
      expect(db.tablas.telefonos_acceso.map((t) => t.telefono_id)).toEqual([null, 'tel-2'])
    })

    it('un 5xx de teléfono se propaga de inmediato', async () => {
      const { AccessCoreError } = await import('@/lib/access-core')
      api.crearTelefono.mockRejectedValue(new AccessCoreError(503, 'unavailable', 'Caído'))
      const { ctx } = contexto({
        ...base(['telefono']),
        telefonos_acceso: [
          { id: 40, domicilio_id: 1, telefono: '8110000001', residente_id: null, telefono_id: null },
          { id: 41, domicilio_id: 1, telefono: '8110000002', residente_id: null, telefono_id: null },
        ],
      })
      const r = await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))
      expect(!r.ok && r.error.message).toBe('Caído')
      expect(api.crearTelefono).toHaveBeenCalledTimes(1)
    })

    it('fija el PIN guardado cuando el medio pin está permitido', async () => {
      const { ctx } = contexto({ ...base(['pin']), pines_acceso: [{ domicilio_id: 1, pin: '4321' }] })
      expect(await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))).toEqual({ ok: true })
      expect(api.fijarPin).toHaveBeenCalledWith(INST, 'h1', '4321')
      expect(api.quitarPin).not.toHaveBeenCalled()
    })

    it('no quita el PIN en access-core cuando pin ya no está permitido', async () => {
      const { db, ctx } = contexto({ ...base([]), pines_acceso: [{ domicilio_id: 1, pin: '4321' }] })
      expect(await ejecutar(ctx, tarea({ operacion: 'reconciliar' }))).toEqual({ ok: true })
      expect(api.quitarPin).not.toHaveBeenCalled()
      expect(api.fijarPin).not.toHaveBeenCalled()
      expect(db.tablas.pines_acceso).toHaveLength(1)
    })
  })
})

describe('tarjeta', () => {
  const tablas = (over: Record<string, unknown> = {}) => ({
    domicilios: [domicilio()],
    ...permite('tarjeta'),
    tarjetas_acceso: [{ id: 10, domicilio_id: 1, numero: '987', descripcion: 'Auto', tarjeta_id: null, ...over }],
  })

  it('crear manda card_code numérico y guarda tarjeta_id', async () => {
    const { db, ctx } = contexto(tablas())
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10 })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.crearTarjeta).toHaveBeenCalledWith(INST, { card_code: 987, holder_id: 'h1', description: 'Auto' }, t.id)
    expect(db.tablas.tarjetas_acceso[0].tarjeta_id).toBe('tj-nueva')
  })

  it('crear: si la fila se borró mientras se creaba, borra la tarjeta remota y termina ok', async () => {
    const { db, ctx } = contexto(tablas())
    api.crearTarjeta.mockImplementation(async () => {
      db.tablas.tarjetas_acceso.length = 0 // la fila se borra entre la lectura y el update
      return { id: 'tj-huerfana' }
    })
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10 })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarTarjeta).toHaveBeenCalledWith(INST, 'tj-huerfana', `${t.id}:compensar`)
    expect(api.crearTarjeta.mock.invocationCallOrder[0]).toBeLessThan(api.borrarTarjeta.mock.invocationCallOrder[0])
  })

  it('crear no hace nada si el tipo de cuota no permite tarjeta', async () => {
    const { db, ctx } = contexto({ ...tablas(), ...permite('pin') })
    expect(await ejecutar(ctx, tarea({ entidad: 'tarjeta', entidad_id: 10 }))).toEqual({ ok: true })
    expect(api.crearTarjeta).not.toHaveBeenCalled()
    expect(db.tablas.tarjetas_acceso[0].tarjeta_id).toBeNull()
  })

  it('crear no hace nada si el domicilio no tiene tipo de cuota', async () => {
    const { ctx } = contexto({ ...tablas(), domicilio_concepto: [] })
    expect(await ejecutar(ctx, tarea({ entidad: 'tarjeta', entidad_id: 10 }))).toEqual({ ok: true })
    expect(api.crearTarjeta).not.toHaveBeenCalled()
  })

  it('crear con la fila presente no compensa', async () => {
    const { ctx } = contexto(tablas())
    await ejecutar(ctx, tarea({ entidad: 'tarjeta', entidad_id: 10 }))
    expect(api.borrarTarjeta).not.toHaveBeenCalled()
  })

  it('crear no hace nada si la fila ya no existe', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], tarjetas_acceso: [] })
    expect(await ejecutar(ctx, tarea({ entidad: 'tarjeta', entidad_id: 10 }))).toEqual({ ok: true })
    expect(api.crearTarjeta).not.toHaveBeenCalled()
  })

  it('actualizar edita la descripción', async () => {
    const { ctx } = contexto(tablas({ tarjeta_id: 'tj-1' }))
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10, operacion: 'actualizar' })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.editarTarjeta).toHaveBeenCalledWith(INST, 'tj-1', { description: 'Auto' }, t.id)
  })

  it('borrar usa el tarjeta_id de la carga', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], tarjetas_acceso: [] })
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10, operacion: 'borrar', carga: { tarjeta_id: 'tj-9' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarTarjeta).toHaveBeenCalledWith(INST, 'tj-9', t.id)
  })

  it('devuelve el error de la API', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    api.crearTarjeta.mockRejectedValue(new AccessCoreError(409, 'conflict', 'Ya existe'))
    const { ctx } = contexto(tablas())
    const r = await ejecutar(ctx, tarea({ entidad: 'tarjeta', entidad_id: 10 }))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error.message).toBe('Ya existe')
  })
})

describe('control: compensación', () => {
  const tablas = () => ({
    domicilios: [domicilio()],
    ...permite('control'),
    fraccionamiento_botones: [{ fraccionamiento_id: 7, boton: 0, panel_id: 'pa', salida: 1 }],
    controles_acceso: [
      { id: 20, domicilio_id: 1, control_id: null, descripcion: null, botones: [{ boton: 0, rf_code: 111, boton_id: null }] },
    ],
  })
  const remoto = { id: 'c-huerfano', buttons: [{ id: 'b0', button: 0, rf_code: 111, outputs: { pa: 1 } }] }

  it('crear: si la fila se borró mientras se creaba, borra el control remoto y termina ok', async () => {
    const { db, ctx } = contexto(tablas())
    api.crearControl.mockImplementation(async () => {
      db.tablas.controles_acceso.length = 0
      return remoto
    })
    const t = tarea({ entidad: 'control', entidad_id: 20 })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarControl).toHaveBeenCalledWith(INST, 'c-huerfano', `${t.id}:compensar`)
  })

  it('crear con la fila presente guarda el id y no compensa', async () => {
    api.crearControl.mockResolvedValue(remoto)
    const { db, ctx } = contexto(tablas())
    expect(await ejecutar(ctx, tarea({ entidad: 'control', entidad_id: 20 }))).toEqual({ ok: true })
    expect(db.tablas.controles_acceso[0].control_id).toBe('c-huerfano')
    expect(api.borrarControl).not.toHaveBeenCalled()
  })
})

describe('control', () => {
  const tablas = (over: Record<string, unknown> = {}) => ({
    domicilios: [domicilio()],
    ...permite('control'),
    fraccionamiento_botones: [
      { fraccionamiento_id: 7, boton: 0, panel_id: 'pa', salida: 1 },
      { fraccionamiento_id: 7, boton: 1, panel_id: 'pb', salida: 3 },
      { fraccionamiento_id: 8, boton: 2, panel_id: 'otro', salida: 0 },
    ],
    controles_acceso: [
      {
        id: 20,
        domicilio_id: 1,
        control_id: null,
        descripcion: null,
        botones: [
          { boton: 0, rf_code: 111, boton_id: null },
          { boton: 1, rf_code: 222, boton_id: null },
          { boton: 2, rf_code: 333, boton_id: null },
        ],
        ...over,
      },
    ],
  })

  it('crear manda outputs por botón según fraccionamiento_botones y guarda los ids', async () => {
    api.crearControl.mockResolvedValue({
      id: 'c1',
      buttons: [
        { id: 'b0', button: 0, rf_code: 111, outputs: { pa: 1 } },
        { id: 'b1', button: 1, rf_code: 222, outputs: { pb: 3 } },
      ],
    })
    const { db, ctx } = contexto(tablas())
    const t = tarea({ entidad: 'control', entidad_id: 20 })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.crearControl).toHaveBeenCalledWith(
      INST,
      {
        holder_id: 'h1',
        description: '',
        buttons: [
          { id: null, button: 0, rf_code: 111, outputs: { pa: 1 } },
          { id: null, button: 1, rf_code: 222, outputs: { pb: 3 } },
        ],
      },
      t.id,
    )
    expect(db.tablas.controles_acceso[0].control_id).toBe('c1')
    expect(db.tablas.controles_acceso[0].botones).toEqual([
      { boton: 0, rf_code: 111, boton_id: 'b0' },
      { boton: 1, rf_code: 222, boton_id: 'b1' },
      { boton: 2, rf_code: 333, boton_id: null },
    ])
  })

  it('crear no hace nada si el tipo de cuota no permite control', async () => {
    const { db, ctx } = contexto({ ...tablas(), ...permite('tarjeta') })
    expect(await ejecutar(ctx, tarea({ entidad: 'control', entidad_id: 20 }))).toEqual({ ok: true })
    expect(api.crearControl).not.toHaveBeenCalled()
    expect(db.tablas.controles_acceso[0].control_id).toBeNull()
  })

  it('crear falla sin reintento si ningún botón tiene salida', async () => {
    const { ctx } = contexto({ ...tablas(), fraccionamiento_botones: [] })
    const r = await ejecutar(ctx, tarea({ entidad: 'control', entidad_id: 20 }))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error.message).toBe('Ningún botón tiene salida configurada')
    expect(api.crearControl).not.toHaveBeenCalled()
  })

  it('actualizar reemplaza con los boton_id conocidos y descripción vacía', async () => {
    api.reemplazarControl.mockResolvedValue({ id: 'c1', buttons: [{ id: 'b0', button: 0, rf_code: 111, outputs: {} }] })
    const { ctx } = contexto(
      tablas({ control_id: 'c1', botones: [{ boton: 0, rf_code: 111, boton_id: 'b0' }] }),
    )
    const t = tarea({ entidad: 'control', entidad_id: 20, operacion: 'actualizar' })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.reemplazarControl).toHaveBeenCalledWith(
      INST,
      'c1',
      { holder_id: 'h1', description: '', buttons: [{ id: 'b0', button: 0, rf_code: 111, outputs: { pa: 1 } }] },
      t.id,
    )
  })

  it('borrar usa el control_id de la carga', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], controles_acceso: [] })
    const t = tarea({ entidad: 'control', entidad_id: 20, operacion: 'borrar', carga: { control_id: 'c9' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarControl).toHaveBeenCalledWith(INST, 'c9', t.id)
  })
})

describe('pin', () => {
  it('fijar lee el PIN de pines_acceso', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], pines_acceso: [{ domicilio_id: 1, pin: '1234' }] })
    expect(await ejecutar(ctx, tarea({ entidad: 'pin', operacion: 'fijar' }))).toEqual({ ok: true })
    expect(api.fijarPin).toHaveBeenCalledWith(INST, 'h1', '1234')
  })

  it('quitar llama a la API', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()] })
    expect(await ejecutar(ctx, tarea({ entidad: 'pin', operacion: 'quitar' }))).toEqual({ ok: true })
    expect(api.quitarPin).toHaveBeenCalledWith(INST, 'h1')
  })
})

describe('preparar / aplicarResultado', () => {
  const tablasTarjeta = (over: Record<string, unknown> = {}) => ({
    domicilios: [domicilio()],
    ...permite('tarjeta'),
    tarjetas_acceso: [{ id: 10, domicilio_id: 1, numero: '987', descripcion: 'Auto', tarjeta_id: null, ...over }],
  })
  const tablasControl = (over: Record<string, unknown> = {}) => ({
    domicilios: [domicilio()],
    ...permite('control'),
    fraccionamiento_botones: [{ fraccionamiento_id: 7, boton: 0, panel_id: 'pa', salida: 1 }],
    controles_acceso: [
      { id: 20, domicilio_id: 1, control_id: null, descripcion: null, botones: [{ boton: 0, rf_code: 111, boton_id: null }], ...over },
    ],
  })

  it('recursoDe agrupa domicilio, tarjeta y control; lo demás no', async () => {
    const { recursoDe } = await import('./operaciones')
    expect(recursoDe(tarea({ operacion: 'actualizar' }))).toBe('titulares')
    expect(recursoDe(tarea({ entidad: 'tarjeta', operacion: 'borrar' }))).toBe('tarjetas')
    expect(recursoDe(tarea({ entidad: 'control' }))).toBe('controles')
    expect(recursoDe(tarea({ operacion: 'asignar' }))).toBeNull()
    expect(recursoDe(tarea({ entidad: 'pin', operacion: 'fijar' }))).toBeNull()
  })

  it('preparar tarjeta:crear devuelve el elemento create', async () => {
    const { preparar } = await import('./operaciones')
    const { ctx } = contexto(tablasTarjeta())
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10 })
    expect(await preparar(ctx, t)).toMatchObject({
      tipo: 'elemento',
      recurso: 'tarjetas',
      elemento: { ref: t.id, op: 'create', idempotency_key: t.id, data: { card_code: 987, holder_id: 'h1', description: 'Auto' } },
    })
  })

  it('preparar tarjeta:crear con tarjeta_id ya puesto se omite', async () => {
    const { preparar } = await import('./operaciones')
    const { ctx } = contexto(tablasTarjeta({ tarjeta_id: 'tj-1' }))
    expect(await preparar(ctx, tarea({ entidad: 'tarjeta', entidad_id: 10 }))).toEqual({ tipo: 'omitida' })
  })

  it('preparar control:actualizar sin control_id se omite', async () => {
    const { preparar } = await import('./operaciones')
    const { ctx } = contexto(tablasControl())
    expect(await preparar(ctx, tarea({ entidad: 'control', entidad_id: 20, operacion: 'actualizar' }))).toEqual({ tipo: 'omitida' })
  })

  it('preparar control:crear sin salidas lanza MSG_SIN_SALIDAS', async () => {
    const { preparar, MSG_SIN_SALIDAS } = await import('./operaciones')
    const { ctx } = contexto({ ...tablasControl(), fraccionamiento_botones: [] })
    await expect(preparar(ctx, tarea({ entidad: 'control', entidad_id: 20 }))).rejects.toThrow(MSG_SIN_SALIDAS)
  })

  it('aplicarResultado tarjeta:crear ok guarda tarjeta_id', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto(tablasTarjeta())
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10 })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'tj-lote' })
    expect(db.tablas.tarjetas_acceso[0].tarjeta_id).toBe('tj-lote')
    expect(api.borrarTarjeta).not.toHaveBeenCalled()
  })

  it('aplicarResultado tarjeta:crear sin filas compensa', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto(tablasTarjeta())
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10 })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    db.tablas.tarjetas_acceso.length = 0
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'tj-lote' })
    expect(api.borrarTarjeta).toHaveBeenCalledWith(INST, 'tj-lote', `${t.id}:compensar`)
  })

  it('aplicarResultado domicilio:crear sin filas borra el titular huérfano', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto({ domicilios: [domicilio({ titular_id: null })] })
    const t = tarea({ carga: { name: 'x', address: 'x', notes: '' } })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    db.tablas.domicilios.length = 0
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'h-lote' })
    expect(api.borrarTitular).toHaveBeenCalledWith(INST, 'h-lote', `${t.id}:huerfano`)
  })

  it('aplicarResultado domicilio:borrar con 404 no lanza', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { ctx } = contexto({ domicilios: [] })
    const t = tarea({ operacion: 'borrar', carga: { titular_id: 'h9' } })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    await expect(
      aplicarResultado(ctx, t, p, { ref: t.id, ok: false, status: 404, code: 'not_found', message: 'No existe' }),
    ).resolves.toBeUndefined()
  })

  it('aplicarResultado tarjeta:borrar con 409 lanza AccessCoreError', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { ctx } = contexto({ domicilios: [domicilio()], tarjetas_acceso: [] })
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10, operacion: 'borrar', carga: { tarjeta_id: 'tj-9' } })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    const e = await aplicarResultado(ctx, t, p, { ref: t.id, ok: false, status: 409, code: 'conflict', message: 'x' }).catch((x) => x)
    expect(e).toBeInstanceOf(AccessCoreError)
    expect(e.status).toBe(409)
  })

  it('ejecutar tarjeta:borrar con respuesta sin cuerpo termina ok', async () => {
    api.borrarTarjeta.mockResolvedValue(undefined as never)
    const { ctx } = contexto({ domicilios: [domicilio()], tarjetas_acceso: [] })
    const t = tarea({ entidad: 'tarjeta', entidad_id: 10, operacion: 'borrar', carga: { tarjeta_id: 'tj-9' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
  })

  it('aplicarResultado control:crear sin filas compensa', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto(tablasControl())
    const t = tarea({ entidad: 'control', entidad_id: 20 })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    db.tablas.controles_acceso.length = 0
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'c-lote', data: { id: 'c-lote', buttons: [] } })
    expect(api.borrarControl).toHaveBeenCalledWith(INST, 'c-lote', `${t.id}:compensar`)
  })

  it('aplicarResultado control:crear ok sin data lee el control y guarda los boton_id', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto(tablasControl())
    api.obtenerControl.mockResolvedValue({ id: 'c-lote', buttons: [{ id: 'b0', button: 0, rf_code: 111, outputs: {} }] })
    const t = tarea({ entidad: 'control', entidad_id: 20 })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'c-lote' })
    expect(api.obtenerControl).toHaveBeenCalledWith(INST, 'c-lote')
    expect(db.tablas.controles_acceso[0]).toMatchObject({ control_id: 'c-lote', botones: [{ boton: 0, rf_code: 111, boton_id: 'b0' }] })
  })

  it('aplicarResultado control:crear ok con data.buttons no lee el control', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto(tablasControl())
    const t = tarea({ entidad: 'control', entidad_id: 20 })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    const data = { id: 'c-lote', buttons: [{ id: 'b9', button: 0, rf_code: 111, outputs: {} }] }
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'c-lote', data })
    expect(api.obtenerControl).not.toHaveBeenCalled()
    expect(db.tablas.controles_acceso[0]).toMatchObject({ botones: [{ boton_id: 'b9' }] })
  })

  it('aplicarResultado control:actualizar ok sin data propaga el error del GET', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { ctx } = contexto(tablasControl({ control_id: 'c1' }))
    api.obtenerControl.mockRejectedValue(new AccessCoreError(502, 'bad_gateway', 'Caído'))
    const t = tarea({ entidad: 'control', entidad_id: 20, operacion: 'actualizar' })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    await expect(aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'c1' })).rejects.toThrow('Caído')
  })

  it('aplicarResultado control:actualizar sin filas no compensa', async () => {
    const { preparar, aplicarResultado } = await import('./operaciones')
    const { db, ctx } = contexto(tablasControl({ control_id: 'c1' }))
    const t = tarea({ entidad: 'control', entidad_id: 20, operacion: 'actualizar' })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    db.tablas.controles_acceso.length = 0
    await aplicarResultado(ctx, t, p, { ref: t.id, ok: true, id: 'c1', data: { id: 'c1', buttons: [] } })
    expect(api.borrarControl).not.toHaveBeenCalled()
  })
})

describe('telefono', () => {
  const tablas = (over: Record<string, unknown> = {}) => ({
    domicilios: [domicilio()],
    ...permite('telefono'),
    residentes: [{ id: 3, nombre: 'Ana' }],
    telefonos_acceso: [{ id: 40, domicilio_id: 1, telefono: '8112345678', residente_id: 3, telefono_id: null, ...over }],
  })

  it('crear manda número, titular y nombre del residente, y guarda telefono_id', async () => {
    const { db, ctx } = contexto(tablas())
    const t = tarea({ entidad: 'telefono', entidad_id: 40 })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.crearTelefono).toHaveBeenCalledWith(INST, { number: '8112345678', holder_id: 'h1', description: 'Ana' }, t.id)
    expect(db.tablas.telefonos_acceso[0].telefono_id).toBe('tel-nuevo')
  })

  it('crear sin residente manda description vacía', async () => {
    const { ctx } = contexto(tablas({ residente_id: null }))
    await ejecutar(ctx, tarea({ entidad: 'telefono', entidad_id: 40 }))
    expect(api.crearTelefono).toHaveBeenCalledWith(INST, { number: '8112345678', holder_id: 'h1', description: '' }, expect.any(String))
  })

  it('crear: si la fila se borró mientras se creaba, compensa borrando el remoto', async () => {
    const { db, ctx } = contexto(tablas())
    api.crearTelefono.mockImplementation(async () => {
      db.tablas.telefonos_acceso.length = 0
      return { id: 'tel-huerfano' }
    })
    const t = tarea({ entidad: 'telefono', entidad_id: 40 })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarTelefono).toHaveBeenCalledWith(INST, 'tel-huerfano', `${t.id}:compensar`)
  })

  it('crear no hace nada si el medio no está permitido', async () => {
    const { db, ctx } = contexto({ ...tablas(), ...permite('tarjeta') })
    expect(await ejecutar(ctx, tarea({ entidad: 'telefono', entidad_id: 40 }))).toEqual({ ok: true })
    expect(api.crearTelefono).not.toHaveBeenCalled()
    expect(db.tablas.telefonos_acceso[0].telefono_id).toBeNull()
  })

  it('crear no hace nada si la fila ya no existe', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], ...permite('telefono'), telefonos_acceso: [] })
    expect(await ejecutar(ctx, tarea({ entidad: 'telefono', entidad_id: 40 }))).toEqual({ ok: true })
    expect(api.crearTelefono).not.toHaveBeenCalled()
  })

  it('actualizar edita con el telefono_id guardado', async () => {
    const { ctx } = contexto(tablas({ telefono_id: 'tel-1' }))
    const t = tarea({ entidad: 'telefono', entidad_id: 40, operacion: 'actualizar' })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.editarTelefono).toHaveBeenCalledWith(INST, 'tel-1', { number: '8112345678', holder_id: 'h1', description: 'Ana' }, t.id)
  })

  it('actualizar sin telefono_id no llama a la API', async () => {
    const { ctx } = contexto(tablas())
    expect(await ejecutar(ctx, tarea({ entidad: 'telefono', entidad_id: 40, operacion: 'actualizar' }))).toEqual({ ok: true })
    expect(api.editarTelefono).not.toHaveBeenCalled()
  })

  it('borrar sin telefono_id en la carga no llama a la API', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], telefonos_acceso: [] })
    expect(await ejecutar(ctx, tarea({ entidad: 'telefono', entidad_id: 40, operacion: 'borrar', carga: {} }))).toEqual({ ok: true })
    expect(api.borrarTelefono).not.toHaveBeenCalled()
  })

  it('borrar usa el telefono_id de la carga', async () => {
    const { ctx } = contexto({ domicilios: [domicilio()], telefonos_acceso: [] })
    const t = tarea({ entidad: 'telefono', entidad_id: 40, operacion: 'borrar', carga: { telefono_id: 'tel-9' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    expect(api.borrarTelefono).toHaveBeenCalledWith(INST, 'tel-9', t.id)
  })

  it('borrar con 404 se da por hecho (individual y por lote)', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    const { preparar, aplicarResultado } = await import('./operaciones')
    api.borrarTelefono.mockRejectedValue(new AccessCoreError(404, 'not_found', 'No existe'))
    const { ctx } = contexto({ domicilios: [], telefonos_acceso: [] })
    const t = tarea({ entidad: 'telefono', entidad_id: null, operacion: 'borrar', carga: { telefono_id: 'tel-9' } })
    expect(await ejecutar(ctx, t)).toEqual({ ok: true })
    const p = await preparar(ctx, t)
    if (p.tipo !== 'elemento') throw new Error('esperaba elemento')
    await expect(
      aplicarResultado(ctx, t, p, { ref: t.id, ok: false, status: 404, code: 'not_found', message: 'No existe' }),
    ).resolves.toBeUndefined()
  })

  it('un 409 devuelve el error de access-core (no reintentable)', async () => {
    const { AccessCoreError } = await import('@/lib/access-core')
    api.crearTelefono.mockRejectedValue(new AccessCoreError(409, 'conflict', 'El número ya existe'))
    const { ctx } = contexto(tablas())
    const r = await ejecutar(ctx, tarea({ entidad: 'telefono', entidad_id: 40 }))
    expect(r.ok).toBe(false)
    expect(!r.ok && r.error.message).toBe('El número ya existe')
    expect(!r.ok && r.error instanceof AccessCoreError && r.error.reintentable).toBe(false)
  })
})
