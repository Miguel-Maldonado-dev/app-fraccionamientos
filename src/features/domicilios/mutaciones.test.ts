import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createClient } from '@/lib/supabase/server'
import { registrarTelefonosDomicilio } from '@/features/residentes/telefono-acceso'
import { encolar, instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import { callsOf, fakeQuery, fakeSupabase, type FakeQuery } from '@/test/fake-query'
import { actualizarDomicilioEn, cambiarPerfilServicioEn, crearDomicilioEn } from './mutaciones'

vi.mock('@/features/residentes/cuentas', () => ({ eliminarCuentaSiSinDomicilios: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/residentes/telefono-acceso', () => ({ registrarTelefonosDomicilio: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/sincronizacion/cola', () => ({ encolar: vi.fn(), instalacionDe: vi.fn() }))
vi.mock('@/features/sincronizacion/disparar', () => ({ dispararSincronizacion: vi.fn() }))

const INST = { fid: 7, instalacionId: 'inst-1' }
const input = { direccion: 'lago 1', fechaAlta: '2026-01-01', observaciones: 'Portón' }

function usar(tables: Record<string, FakeQuery | FakeQuery[]>) {
  const sb = fakeSupabase(tables)
  vi.mocked(createClient).mockResolvedValue(sb as never)
  return sb
}

const tareas = () => vi.mocked(encolar).mock.calls.flatMap(([, t]) => t)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(instalacionDe).mockResolvedValue(INST)
  vi.mocked(encolar).mockResolvedValue(undefined)
})

describe('crearDomicilioEn', () => {
  test('encola domicilio crear y luego asignar, después de insertar, y dispara', async () => {
    const insert = fakeQuery({ data: { id: 40 } })
    const concepto = fakeQuery()
    usar({ domicilios_info: fakeQuery({ data: [] }), domicilios: insert, domicilio_concepto: concepto })

    const r = await crearDomicilioEn(null, 'u1', { ...input, conceptoId: '2' })

    expect(r).toEqual({ ok: true, data: { id: 40 } })
    expect(instalacionDe).toHaveBeenCalledWith(expect.anything(), null)
    expect(tareas()).toEqual([
      {
        fraccionamientoId: 7,
        domicilioId: 40,
        entidad: 'domicilio',
        entidadId: 40,
        operacion: 'crear',
        carga: { kind: 'domicilio', name: 'LAGO 1', address: 'LAGO 1', notes: 'Portón' },
      },
      { fraccionamientoId: 7, domicilioId: 40, entidad: 'domicilio', entidadId: null, operacion: 'asignar' },
    ])
    // El domicilio y su tipo de cuota existen antes de encolar.
    const encolarAt = vi.mocked(encolar).mock.invocationCallOrder[0]
    expect(vi.mocked(createClient).mock.invocationCallOrder[0]).toBeLessThan(encolarAt)
    expect(callsOf(concepto, 'insert')).toHaveLength(1)
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
  })

  test('sin instalación no encola ni dispara', async () => {
    vi.mocked(instalacionDe).mockResolvedValue(null)
    usar({ domicilios_info: fakeQuery({ data: [] }), domicilios: fakeQuery({ data: { id: 40 } }) })

    const r = await crearDomicilioEn(null, 'u1', input)

    expect(r.ok).toBe(true)
    expect(encolar).not.toHaveBeenCalled()
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('la consola encola con su fraccionamiento explícito', async () => {
    usar({ domicilios: [fakeQuery({ data: [] }), fakeQuery({ data: { id: 41 } })] })
    await crearDomicilioEn(7, 'u0', input)
    expect(instalacionDe).toHaveBeenCalledWith(expect.anything(), 7)
    expect(tareas().map((t) => t.operacion)).toEqual(['crear', 'asignar'])
  })
})

describe('actualizarDomicilioEn', () => {
  const actual = { direccion: 'LAGO 1', observaciones: 'Portón', fraccionamiento_id: 1 }

  test('cambiar el tipo de cuota encola reconciliar y asignar antes de escribir', async () => {
    const lectura = fakeQuery({ data: actual })
    const update = fakeQuery()
    const concepto = fakeQuery({ data: { id: 9, domicilio_id: 5, concepto_id: 1 } })
    usar({ domicilios: [lectura, update], domicilio_concepto: concepto })

    const r = await actualizarDomicilioEn(null, 5, { ...input, conceptoId: 3 })

    expect(r).toEqual({ ok: true, data: undefined })
    expect(tareas()).toEqual([
      { fraccionamientoId: 7, domicilioId: 5, entidad: 'domicilio', entidadId: null, operacion: 'reconciliar' },
      { fraccionamientoId: 7, domicilioId: 5, entidad: 'domicilio', entidadId: null, operacion: 'asignar' },
    ])
    expect(callsOf(concepto, 'update')[0].args).toEqual([{ concepto_id: 3 }])
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
    // Con el tipo nuevo se registran los números de los residentes que falten, después de escribir el tipo.
    expect(vi.mocked(registrarTelefonosDomicilio).mock.calls[0].slice(1)).toEqual([{ domicilioId: 5, fraccionamientoId: 1 }, { disparar: false }])
    expect(vi.mocked(registrarTelefonosDomicilio).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(dispararSincronizacion).mock.invocationCallOrder[0],
    )
  })

  test('sin cambio de tipo de cuota no registra números', async () => {
    usar({
      domicilios: [fakeQuery({ data: actual }), fakeQuery()],
      domicilio_concepto: fakeQuery({ data: { id: 9, domicilio_id: 5, concepto_id: 3 } }),
    })
    await actualizarDomicilioEn(null, 5, { ...input, direccion: 'lago 2', conceptoId: 3 })
    expect(registrarTelefonosDomicilio).not.toHaveBeenCalled()
  })

  test('cambiar dirección u observaciones encola domicilio actualizar con los datos nuevos', async () => {
    usar({
      domicilios: [fakeQuery({ data: actual }), fakeQuery()],
      domicilio_concepto: fakeQuery({ data: { id: 9, domicilio_id: 5, concepto_id: 3 } }),
    })

    await actualizarDomicilioEn(null, 5, { ...input, direccion: 'lago 2', observaciones: '', conceptoId: 3 })

    expect(tareas()).toEqual([
      {
        fraccionamientoId: 7,
        domicilioId: 5,
        entidad: 'domicilio',
        entidadId: 5,
        operacion: 'actualizar',
        carga: { kind: 'domicilio', name: 'LAGO 2', address: 'LAGO 2', notes: '' },
      },
    ])
  })

  test('sin cambios sincronizables (solo fecha) no encola', async () => {
    usar({
      domicilios: [fakeQuery({ data: actual }), fakeQuery()],
      domicilio_concepto: fakeQuery({ data: { id: 9, domicilio_id: 5, concepto_id: 3 } }),
    })
    await actualizarDomicilioEn(null, 5, { ...input, fechaAlta: '2026-02-01', conceptoId: 3 })
    expect(encolar).not.toHaveBeenCalled()
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('encola antes del update: si el update falla, la tarea ya está en la cola', async () => {
    const update = fakeQuery({ error: { message: 'caída' } })
    usar({ domicilios: [fakeQuery({ data: actual }), update], domicilio_concepto: fakeQuery({ data: null }) })

    await expect(actualizarDomicilioEn(null, 5, { ...input, direccion: 'lago 2' })).rejects.toThrow('caída')

    expect(tareas().map((t) => t.operacion)).toEqual(['actualizar'])
  })

  test('la consola nunca encola reconciliar (no cambia el tipo de cuota)', async () => {
    usar({ domicilios: [fakeQuery({ data: actual }), fakeQuery({ data: [{ id: 5 }] })] })
    await actualizarDomicilioEn(7, 5, { ...input, direccion: 'lago 2', conceptoId: 3 })
    expect(instalacionDe).toHaveBeenCalledWith(expect.anything(), 7)
    expect(tareas().map((t) => t.operacion)).toEqual(['actualizar'])
  })

  test('sin instalación no encola', async () => {
    vi.mocked(instalacionDe).mockResolvedValue(null)
    usar({
      domicilios: [fakeQuery({ data: actual }), fakeQuery()],
      domicilio_concepto: fakeQuery({ data: { id: 9, domicilio_id: 5, concepto_id: 1 } }),
    })
    const r = await actualizarDomicilioEn(null, 5, { ...input, direccion: 'lago 2', conceptoId: 3 })
    expect(r.ok).toBe(true)
    expect(encolar).not.toHaveBeenCalled()
  })
})

describe('cambiarPerfilServicioEn', () => {
  const NUEVO = '3f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f'
  const VIEJO = '11111111-2222-4333-8444-555555555555'

  test('rechaza un domicilio normal sin escribir ni encolar', async () => {
    const update = fakeQuery()
    usar({ domicilios: [fakeQuery({ data: { es_servicio: false, perfil_servicio_id: null } }), update] })
    const r = await cambiarPerfilServicioEn(null, 5, NUEVO, 'Servicios')
    expect(r).toEqual({ ok: false, error: 'Solo las cuentas de servicio tienen perfil de acceso propio.' })
    expect(callsOf(update, 'update')).toHaveLength(0)
    expect(encolar).not.toHaveBeenCalled()
  })

  test('cuenta de servicio: encola reconciliar y asignar antes de escribir, actualiza y dispara', async () => {
    const lectura = fakeQuery({ data: { es_servicio: true, perfil_servicio_id: VIEJO } })
    const update = fakeQuery({ data: [{ id: 5 }] })
    usar({ domicilios: [lectura, update] })
    const r = await cambiarPerfilServicioEn(null, 5, NUEVO, 'Servicios')
    expect(r).toEqual({ ok: true, data: undefined })
    // Mismo mecanismo que el cambio de tipo de cuota de un domicilio.
    expect(tareas()).toEqual([
      { fraccionamientoId: 7, domicilioId: 5, entidad: 'domicilio', entidadId: null, operacion: 'reconciliar' },
      { fraccionamientoId: 7, domicilioId: 5, entidad: 'domicilio', entidadId: null, operacion: 'asignar' },
    ])
    expect(callsOf(update, 'update')[0].args).toEqual([{ perfil_servicio_id: NUEVO, perfil_servicio_nombre: 'Servicios' }])
    expect(callsOf(update, 'eq').map((c) => c.args)).toEqual([['id', 5], ['es_servicio', true]])
    expect(vi.mocked(encolar).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(dispararSincronizacion).mock.invocationCallOrder[0])
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
  })

  test('el mismo perfil solo actualiza el nombre, sin encolar', async () => {
    const update = fakeQuery({ data: [{ id: 5 }] })
    usar({ domicilios: [fakeQuery({ data: { es_servicio: true, perfil_servicio_id: NUEVO } }), update] })
    expect((await cambiarPerfilServicioEn(null, 5, NUEVO, 'Renombrado')).ok).toBe(true)
    expect(encolar).not.toHaveBeenCalled()
    expect(callsOf(update, 'update')).toHaveLength(1)
  })

  test('la consola filtra lectura y escritura por su fraccionamiento', async () => {
    const lectura = fakeQuery({ data: { es_servicio: true, perfil_servicio_id: VIEJO } })
    const update = fakeQuery({ data: [{ id: 5 }] })
    usar({ domicilios: [lectura, update] })
    await cambiarPerfilServicioEn(3, 5, NUEVO, 'Servicios')
    expect(callsOf(lectura, 'eq').map((c) => c.args)).toContainEqual(['fraccionamiento_id', 3])
    expect(callsOf(update, 'eq').map((c) => c.args)).toContainEqual(['fraccionamiento_id', 3])
    expect(instalacionDe).toHaveBeenCalledWith(expect.anything(), 3)
  })

  test('domicilio inexistente', async () => {
    usar({ domicilios: fakeQuery({ data: null }) })
    expect(await cambiarPerfilServicioEn(null, 5, NUEVO, 'Servicios')).toEqual({
      ok: false,
      error: 'El domicilio ya no existe. Recarga la página.',
    })
  })

  test('valida el perfil', async () => {
    expect((await cambiarPerfilServicioEn(null, 5, 'no-uuid', 'Servicios')).ok).toBe(false)
    expect(createClient).not.toHaveBeenCalled()
  })
})

