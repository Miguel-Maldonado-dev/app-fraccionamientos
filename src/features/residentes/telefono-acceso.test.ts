import { beforeEach, describe, expect, test, vi } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase, type FakeQuery } from '@/test/fake-query'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import { registrarTelefonosDomicilio, sincronizarTelefonoAcceso } from './telefono-acceso'

vi.mock('@/features/sincronizacion/disparar', () => ({ dispararSincronizacion: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', () => ({ getTenantContext: vi.fn() }))

const base = { residenteId: 5, domicilioId: 9, fraccionamientoId: 1, telefonoAnterior: null, telefonoNuevo: '3312345678' }
const fila = (id: number, telefono: string, telefono_id: string | null = null) => ({ id, domicilio_id: 9, telefono, telefono_id })

/** `ta`: consultas a telefonos_acceso en orden (propias, [delete], existente, insert). */
function cliente({
  medios = ['telefono'] as string[] | null,
  ta,
  instalacion = 'inst-1' as string | null,
  residentes = [] as { id: number; telefono: string | null }[],
}: { medios?: string[] | null; ta: FakeQuery[]; instalacion?: string | null; residentes?: { id: number; telefono: string | null }[] }) {
  const cola = fakeQuery({})
  const s = fakeSupabase({
    domicilio_concepto: fakeQuery({ data: { concepto_id: 3 } }),
    concepto_pago_acceso: fakeQuery({ data: medios ? { medios } : null }),
    fraccionamientos: fakeQuery({ data: { instalacion_id: instalacion } }),
    sincronizaciones_acceso: cola,
    telefonos_acceso: ta,
    residentes: fakeQuery({ data: residentes }),
  })
  return { s: s as never, cola }
}

beforeEach(() => vi.clearAllMocks())

describe('sincronizarTelefonoAcceso', () => {
  test('alta de un residente sin app: crea la fila y encola telefono:crear', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: [] }), fakeQuery({ data: { id: 11 } })]
    const { s, cola } = cliente({ ta })
    expect(await sincronizarTelefonoAcceso(s, base)).toBeNull()
    expect(callsOf(ta[2], 'insert')[0].args).toEqual([
      { domicilio_id: 9, telefono: '3312345678', fraccionamiento_id: 1, residente_id: 5 },
    ])
    expect(callsOf(cola, 'insert')[0].args[0]).toEqual([
      { fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: 11, operacion: 'crear', carga: {} },
    ])
    expect(dispararSincronizacion).toHaveBeenCalledTimes(1)
  })

  test('normaliza el número (+52, espacios)', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: [] }), fakeQuery({ data: { id: 11 } })]
    const { s } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoNuevo: '+52 33 1234 5678' })
    expect((callsOf(ta[2], 'insert')[0].args[0] as { telefono: string }).telefono).toBe('3312345678')
  })

  test('con disparar: false encola pero no dispara (carga masiva dispara por bloque)', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: [] }), fakeQuery({ data: { id: 11 } })]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, base, { disparar: false })
    expect(callsOf(cola, 'insert')).toHaveLength(1)
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('sin instalación: crea la fila pero no encola ni dispara', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: [] }), fakeQuery({ data: { id: 11 } })]
    const { s, cola } = cliente({ ta, instalacion: null })
    await sincronizarTelefonoAcceso(s, base)
    expect(callsOf(ta[2], 'insert')).toHaveLength(1)
    expect(callsOf(cola, 'insert')).toHaveLength(0)
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('7 dígitos no crean fila (ni consultan)', async () => {
    const ta = [fakeQuery({ data: [] })]
    const { s, cola } = cliente({ ta })
    expect(await sincronizarTelefonoAcceso(s, { ...base, telefonoNuevo: '3312345' })).toBeNull()
    expect(ta[0].calls).toHaveLength(0)
    expect(callsOf(cola, 'insert')).toHaveLength(0)
  })

  test('un medio no habilitado no crea fila', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({})]
    const { s, cola } = cliente({ medios: ['tarjeta'], ta })
    await sincronizarTelefonoAcceso(s, base)
    expect(callsOf(ta[1], 'insert')).toHaveLength(0)
    expect(callsOf(cola, 'insert')).toHaveLength(0)
  })

  test('sin configuración de acceso no crea fila', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({})]
    const { s } = cliente({ medios: null, ta })
    await sincronizarTelefonoAcceso(s, base)
    expect(callsOf(ta[1], 'insert')).toHaveLength(0)
  })

  test('el tope del domicilio se respeta: aviso sin fallar ni encolar', async () => {
    const ta = [
      fakeQuery({ data: [] }),
      fakeQuery({ data: [] }),
      fakeQuery({ error: { code: 'P0001', message: 'Este domicilio ya tiene el máximo de teléfonos (4).' } }),
    ]
    const { s, cola } = cliente({ ta })
    expect(await sincronizarTelefonoAcceso(s, base)).toEqual({ telefonoOmitido: true, max: 4 })
    expect(callsOf(cola, 'insert')).toHaveLength(0)
  })

  test('otro error al insertar se lanza', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: [] }), fakeQuery({ error: { code: '23505', message: 'dup' } })]
    const { s } = cliente({ ta })
    await expect(sincronizarTelefonoAcceso(s, base)).rejects.toThrow('dup')
  })

  test('ya registrado en el domicilio (p. ej. a mano): no se duplica', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: [{ id: 1 }] }), fakeQuery({})]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, base)
    expect(callsOf(ta[2], 'insert')).toHaveLength(0)
    expect(callsOf(cola, 'insert')).toHaveLength(0)
  })

  test('cambio de número: encola telefono:borrar con su telefono_id antes de borrar, luego crea', async () => {
    const ta = [
      fakeQuery({ data: [fila(7, '3300000000', 'ext-7')] }),
      fakeQuery({}),
      fakeQuery({ data: [] }),
      fakeQuery({ data: { id: 12 } }),
    ]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3300000000' })
    expect(callsOf(ta[0], 'eq')[0].args).toEqual(['residente_id', 5])
    expect(callsOf(ta[1], 'in')[0].args).toEqual(['id', [7]])
    expect(callsOf(ta[3], 'insert')).toHaveLength(1)
    const inserts = callsOf(cola, 'insert').map((c) => c.args[0])
    expect(inserts).toEqual([
      [{ fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: 7, operacion: 'borrar', carga: { telefono_id: 'ext-7' } }],
      [{ fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: 12, operacion: 'crear', carga: {} }],
    ])
    expect(dispararSincronizacion).toHaveBeenCalledTimes(1)
  })

  test('dos cambios: borra toda fila sobrante del residente (una sola viva) y encola sus borrados', async () => {
    // Tras el primer cambio quedó la fila 12 (aún sin sincronizar) y una vieja 7 con id externo.
    const ta = [
      fakeQuery({ data: [fila(7, '3300000000', 'ext-7'), fila(12, '3312345678'), fila(13, '3399999999', 'ext-13')] }),
      fakeQuery({}),
      fakeQuery({ data: [{ id: 13 }] }),
    ]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3312345678', telefonoNuevo: '3399999999' })
    expect(callsOf(ta[1], 'in')[0].args).toEqual(['id', [7, 12]])
    const borrados = callsOf(cola, 'insert')[0].args[0] as { entidad_id: number; carga: unknown }[]
    // La 12 no tiene telefono_id: se borra local sin tarea (telefono:crear la omitirá al no hallar la fila).
    expect(borrados.map((b) => [b.entidad_id, b.carga])).toEqual([[7, { telefono_id: 'ext-7' }]])
    expect(callsOf(cola, 'insert')).toHaveLength(1)
  })

  test('borrar un residente (nuevo null) borra su número aunque el medio ya no esté habilitado', async () => {
    const ta = [fakeQuery({ data: [fila(7, '3312345678', 'ext-7')] }), fakeQuery({})]
    const { s, cola } = cliente({ medios: ['tarjeta'], ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3312345678', telefonoNuevo: null })
    expect(callsOf(ta[1], 'delete')).toHaveLength(1)
    expect(callsOf(cola, 'insert')[0].args[0]).toEqual([
      { fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: 7, operacion: 'borrar', carga: { telefono_id: 'ext-7' } },
    ])
  })

  test('las filas manuales no se tocan: el borrado se limita a las del residente', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({})]
    const { s } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3300000000', telefonoNuevo: null })
    expect(callsOf(ta[0], 'eq').map((c) => c.args)).toEqual([['residente_id', 5]])
    expect(callsOf(ta[1], 'delete')).toHaveLength(0)
  })

  test('carrera: si el crear terminó entre la lectura y el borrado, encola el borrar con el telefono_id devuelto', async () => {
    // Al leer, la 12 no tenía telefono_id; el delete devuelve el que el worker guardó entretanto.
    const ta = [
      fakeQuery({ data: [fila(12, '3300000000')] }),
      fakeQuery({ data: [{ id: 12, domicilio_id: 9, telefono_id: 'ext-12' }] }),
    ]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3300000000', telefonoNuevo: null })
    expect(callsOf(ta[1], 'select')[0].args).toEqual(['id, domicilio_id, telefono_id'])
    expect(callsOf(cola, 'insert')[0].args[0]).toEqual([
      { fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: null, operacion: 'borrar', carga: { telefono_id: 'ext-12' } },
    ])
    expect(dispararSincronizacion).toHaveBeenCalledTimes(1)
  })

  test('el borrar encolado antes del delete no se repite con lo que devuelve el delete', async () => {
    const ta = [fakeQuery({ data: [fila(7, '3300000000', 'ext-7')] }), fakeQuery({ data: [{ id: 7, domicilio_id: 9, telefono_id: 'ext-7' }] })]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3300000000', telefonoNuevo: null })
    expect(callsOf(cola, 'insert')).toHaveLength(1)
  })

  test('cambio de nombre con el mismo número sincronizado encola telefono:actualizar', async () => {
    const ta = [fakeQuery({ data: [fila(7, '3312345678', 'ext-7')] }), fakeQuery({ data: [{ id: 7 }] })]
    const { s, cola } = cliente({ ta })
    await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3312345678', nombreCambio: true })
    expect(callsOf(cola, 'insert')[0].args[0]).toEqual([
      { fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: 7, operacion: 'actualizar', carga: {} },
    ])
    expect(callsOf(ta[0], 'delete')).toHaveLength(0)
  })

  test('sin cambio de nombre, o con el número aún sin sincronizar, no encola actualizar', async () => {
    for (const [telefonoId, nombreCambio] of [['ext-7', false], [null, true]] as const) {
      const ta = [fakeQuery({ data: [fila(7, '3312345678', telefonoId)] }), fakeQuery({ data: [{ id: 7 }] })]
      const { s, cola } = cliente({ ta })
      await sincronizarTelefonoAcceso(s, { ...base, telefonoAnterior: '3312345678', nombreCambio })
      expect(callsOf(cola, 'insert')).toHaveLength(0)
    }
  })
})

describe('registrarTelefonosDomicilio', () => {
  const dom = { domicilioId: 9, fraccionamientoId: 1 }

  test('crea las filas que faltan (sin duplicar ni números inválidos) y encola telefono:crear', async () => {
    const residentes = [
      { id: 1, telefono: '33 1234 5678' },
      { id: 2, telefono: '12345' },
      { id: 3, telefono: '3300000000' },
    ]
    // Por residente válido: existente, insert. El 3 ya está registrado.
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: { id: 21 } }), fakeQuery({ data: [{ id: 5 }] })]
    const { s, cola } = cliente({ ta, residentes })
    expect(await registrarTelefonosDomicilio(s, dom)).toBeNull()
    expect(callsOf(ta[1], 'insert')[0].args).toEqual([
      { domicilio_id: 9, telefono: '3312345678', fraccionamiento_id: 1, residente_id: 1 },
    ])
    expect(callsOf(ta[2], 'insert')).toHaveLength(0)
    expect(callsOf(cola, 'insert').map((c) => c.args[0])).toEqual([
      [{ fraccionamiento_id: 1, domicilio_id: 9, entidad: 'telefono', entidad_id: 21, operacion: 'crear', carga: {} }],
    ])
    expect(dispararSincronizacion).toHaveBeenCalledWith(1)
  })

  test('el principal va primero y se detiene en el tope', async () => {
    const residentes = [{ id: 1, telefono: '3312345678' }, { id: 2, telefono: '3300000000' }]
    const ta = [
      fakeQuery({ data: [] }),
      fakeQuery({ error: { code: 'P0001', message: 'Este domicilio ya tiene el máximo de teléfonos (4).' } }),
      fakeQuery({ data: [] }),
    ]
    const { s, cola } = cliente({ ta, residentes })
    const r = registrarTelefonosDomicilio(s, dom, { disparar: false })
    expect(await r).toEqual({ telefonoOmitido: true, max: 4 })
    expect(callsOf(ta[2], 'select')).toHaveLength(0)
    expect(callsOf(cola, 'insert')).toHaveLength(0)
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('con disparar: false encola sin disparar', async () => {
    const ta = [fakeQuery({ data: [] }), fakeQuery({ data: { id: 21 } })]
    const { s, cola } = cliente({ ta, residentes: [{ id: 1, telefono: '3312345678' }] })
    await registrarTelefonosDomicilio(s, dom, { disparar: false })
    expect(callsOf(cola, 'insert')).toHaveLength(1)
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('si el tipo de cuota no habilita telefono no lee residentes ni crea filas', async () => {
    const ta = [fakeQuery({})]
    const { s } = cliente({ ta, medios: ['tarjeta'], residentes: [{ id: 1, telefono: '3312345678' }] })
    expect(await registrarTelefonosDomicilio(s, dom)).toBeNull()
    expect(callsOf(ta[0], 'select')).toHaveLength(0)
  })
})
