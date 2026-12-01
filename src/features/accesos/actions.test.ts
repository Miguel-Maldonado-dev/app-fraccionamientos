import { beforeEach, describe, expect, test, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { createClient } from '@/lib/supabase/server'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { encolar, instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import {
  actualizarTarjeta,
  crearTarjeta,
  eliminarTarjeta,
  eliminarTelefono,
} from './actions'
import { MSG_ACCESO_NO_ENCONTRADO } from './messages'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: vi.fn() }))
vi.mock('@/features/sincronizacion/cola', () => ({ encolar: vi.fn(), instalacionDe: vi.fn() }))
vi.mock('@/features/sincronizacion/disparar', () => ({ dispararSincronizacion: vi.fn() }))

const user = { id: 'u1', email: 'a@b.c', userName: 'Ana', roleName: 'administrador', isActive: true }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentUser).mockResolvedValue(user as never)
  vi.mocked(instalacionDe).mockResolvedValue({ fid: 7, instalacionId: 'inst-1' })
  vi.mocked(encolar).mockResolvedValue(undefined)
})

const tareas = () => vi.mocked(encolar).mock.calls.flatMap(([, t]) => t)
const usar = (tables: Parameters<typeof fakeSupabase>[0]) => {
  const sb = fakeSupabase(tables)
  vi.mocked(createClient).mockResolvedValue(sb as never)
  return sb
}

describe('eliminarTelefono', () => {
  test('una fila manual con telefono_id encola borrar ANTES de borrarla', async () => {
    const lectura = fakeQuery({ data: { id: 4, domicilio_id: 9, telefono_id: 'tel-1', residente_id: null } })
    const borrar = fakeQuery()
    usar({ telefonos_acceso: [lectura, borrar] })
    let filaBorradaAlEncolar = true
    vi.mocked(encolar).mockImplementation(async () => {
      filaBorradaAlEncolar = callsOf(borrar, 'delete').length > 0
    })

    const r = await eliminarTelefono(4, 9)

    expect(r.ok).toBe(true)
    expect(tareas()).toEqual([
      { fraccionamientoId: 7, domicilioId: 9, entidad: 'telefono', entidadId: 4, operacion: 'borrar', carga: { telefono_id: 'tel-1' } },
    ])
    expect(filaBorradaAlEncolar).toBe(false)
    expect(callsOf(borrar, 'delete')).toHaveLength(1)
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/9')
  })

  test('sin telefono_id solo borra la fila, sin encolar', async () => {
    const borrar = fakeQuery()
    usar({ telefonos_acceso: [fakeQuery({ data: { id: 4, domicilio_id: 9, telefono_id: null, residente_id: null } }), borrar] })
    expect((await eliminarTelefono(4, 9)).ok).toBe(true)
    expect(encolar).not.toHaveBeenCalled()
    expect(callsOf(borrar, 'delete')).toHaveLength(1)
  })

  test('carrera: si el alta terminó entre la lectura y el borrado, encola borrar con el telefono_id devuelto', async () => {
    const borrar = fakeQuery({ data: [{ id: 4, domicilio_id: 9, telefono_id: 'tel-tarde' }] })
    usar({ telefonos_acceso: [fakeQuery({ data: { id: 4, domicilio_id: 9, telefono_id: null, residente_id: null } }), borrar] })
    expect((await eliminarTelefono(4, 9)).ok).toBe(true)
    expect(callsOf(borrar, 'select')[0].args).toEqual(['id, domicilio_id, telefono_id'])
    expect(tareas()).toEqual([
      { fraccionamientoId: 7, domicilioId: 9, entidad: 'telefono', entidadId: null, operacion: 'borrar', carga: { telefono_id: 'tel-tarde' } },
    ])
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
  })

  test('una fila de residente no se elimina aquí', async () => {
    const borrar = fakeQuery()
    usar({ telefonos_acceso: [fakeQuery({ data: { id: 4, domicilio_id: 9, telefono_id: 'tel-1', residente_id: 3 } }), borrar] })
    expect((await eliminarTelefono(4, 9)).ok).toBe(false)
    expect(encolar).not.toHaveBeenCalled()
    expect(callsOf(borrar, 'delete')).toHaveLength(0)
  })

  test('si no se puede encolar no borra la fila', async () => {
    vi.mocked(encolar).mockRejectedValue(new Error('cola caída'))
    const borrar = fakeQuery()
    usar({ telefonos_acceso: [fakeQuery({ data: { id: 4, domicilio_id: 9, telefono_id: 'tel-1', residente_id: null } }), borrar] })
    expect((await eliminarTelefono(4, 9)).ok).toBe(false)
    expect(callsOf(borrar, 'delete')).toHaveLength(0)
  })

  test('una fila inexistente devuelve el aviso', async () => {
    usar({ telefonos_acceso: fakeQuery({ data: null }) })
    expect(await eliminarTelefono(4, 9)).toEqual({ ok: false, error: MSG_ACCESO_NO_ENCONTRADO })
  })
})

describe('crearTarjeta', () => {
  test('el tope del domicilio (trigger) llega como error sin encolar', async () => {
    usar({ tarjetas_acceso: fakeQuery({ error: { code: 'P0001', message: 'Este domicilio ya tiene el máximo de tarjetas (5).' } }) })
    const r = await crearTarjeta(9, { numero: '123' })
    expect(r).toEqual({ ok: false, error: 'Este domicilio ya tiene el máximo de tarjetas (5).' })
    expect(encolar).not.toHaveBeenCalled()
  })

  test('rechaza un número que no cabe en 32 bits', async () => {
    const q = fakeQuery({ count: 0 })
    usar({ tarjetas_acceso: q })
    const r = await crearTarjeta(9, { numero: '4294967296' })
    expect(r).toEqual({ ok: false, error: 'El número excede 32 bits (máximo 4294967295)' })
    expect(callsOf(q, 'insert')).toHaveLength(0)
  })

  test('rechaza una descripción de más de 60 caracteres', async () => {
    usar({ tarjetas_acceso: fakeQuery({ count: 0 }) })
    const r = await crearTarjeta(9, { numero: '123', descripcion: 'x'.repeat(61) })
    expect(r).toEqual({ ok: false, error: 'Máximo 60 caracteres' })
  })

  test('inserta con descripción y encola tarjeta crear con el id nuevo', async () => {
    const insert = fakeQuery({ data: { id: 31 } })
    usar({ tarjetas_acceso: [insert] })
    const r = await crearTarjeta(9, { numero: '4294967295', descripcion: ' Auto ' })
    expect(r).toEqual({ ok: true, data: undefined })
    expect(callsOf(insert, 'insert')[0].args).toEqual([{ domicilio_id: 9, numero: '4294967295', descripcion: 'Auto' }])
    expect(tareas()).toEqual([
      { fraccionamientoId: 7, domicilioId: 9, entidad: 'tarjeta', entidadId: 31, operacion: 'crear' },
    ])
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/9')
  })

  test('si no se puede encolar, borra la tarjeta recién creada para poder reintentar', async () => {
    vi.mocked(encolar).mockRejectedValue(new Error('cola caída'))
    const insert = fakeQuery({ data: { id: 31 } })
    const borrar = fakeQuery()
    usar({ tarjetas_acceso: [insert, borrar] })
    expect((await crearTarjeta(9, { numero: '123' })).ok).toBe(false)
    expect(callsOf(borrar, 'delete')).toHaveLength(1)
    expect(callsOf(borrar, 'eq')[0].args).toEqual(['id', 31])
  })

  test('sin instalación inserta sin encolar', async () => {
    vi.mocked(instalacionDe).mockResolvedValue(null)
    usar({ tarjetas_acceso: [fakeQuery({ data: { id: 31 } })] })
    expect((await crearTarjeta(9, { numero: '123' })).ok).toBe(true)
    expect(encolar).not.toHaveBeenCalled()
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })
})

describe('actualizarTarjeta', () => {
  test('solo cambia la descripción y encola tarjeta actualizar antes de escribir', async () => {
    const lectura = fakeQuery({ data: { id: 5, domicilio_id: 9, tarjeta_id: 'tj-1' } })
    const update = fakeQuery()
    usar({ tarjetas_acceso: [lectura, update] })
    const r = await actualizarTarjeta(5, 9, 'Moto')
    expect(r.ok).toBe(true)
    expect(callsOf(update, 'update')[0].args).toEqual([{ descripcion: 'Moto' }])
    expect(callsOf(update, 'eq')[0].args).toEqual(['id', 5])
    expect(tareas()).toEqual([
      { fraccionamientoId: 7, domicilioId: 9, entidad: 'tarjeta', entidadId: 5, operacion: 'actualizar' },
    ])
    expect(vi.mocked(encolar).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(dispararSincronizacion).mock.invocationCallOrder[0],
    )
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/9')
  })

  test('descripción vacía se guarda como nula', async () => {
    const update = fakeQuery()
    usar({ tarjetas_acceso: [fakeQuery({ data: { id: 5, domicilio_id: 9, tarjeta_id: null } }), update] })
    await actualizarTarjeta(5, 9, '  ')
    expect(callsOf(update, 'update')[0].args).toEqual([{ descripcion: null }])
  })

  test('si la tarjeta ya no existe no encola', async () => {
    usar({ tarjetas_acceso: fakeQuery({ data: null }) })
    expect(await actualizarTarjeta(5, 9, 'Moto')).toEqual({ ok: false, error: MSG_ACCESO_NO_ENCONTRADO })
    expect(encolar).not.toHaveBeenCalled()
  })
})

describe('eliminarTarjeta', () => {
  test('encola borrar con tarjeta_id ANTES de borrar la fila', async () => {
    const lectura = fakeQuery({ data: { id: 5, domicilio_id: 9, tarjeta_id: 'tj-1' } })
    const borrar = fakeQuery()
    usar({ tarjetas_acceso: [lectura, borrar] })
    let filaBorradaAlEncolar = true
    vi.mocked(encolar).mockImplementation(async () => {
      filaBorradaAlEncolar = callsOf(borrar, 'delete').length > 0
    })

    const r = await eliminarTarjeta(5, 9)

    expect(r.ok).toBe(true)
    expect(tareas()).toEqual([
      {
        fraccionamientoId: 7,
        domicilioId: 9,
        entidad: 'tarjeta',
        entidadId: 5,
        operacion: 'borrar',
        carga: { tarjeta_id: 'tj-1' },
      },
    ])
    expect(filaBorradaAlEncolar).toBe(false)
    expect(callsOf(borrar, 'delete')).toHaveLength(1)
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
  })

  test('si no se puede encolar no borra la fila', async () => {
    vi.mocked(encolar).mockRejectedValue(new Error('cola caída'))
    const borrar = fakeQuery()
    usar({ tarjetas_acceso: [fakeQuery({ data: { id: 5, domicilio_id: 9, tarjeta_id: 'tj-1' } }), borrar] })
    expect((await eliminarTarjeta(5, 9)).ok).toBe(false)
    expect(callsOf(borrar, 'delete')).toHaveLength(0)
  })
})

describe('permisos', () => {
  test('un tesorero no puede escribir teléfonos ni tarjetas', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName: 'tesorero' } as never)
    expect(await eliminarTelefono(1, 9)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await crearTarjeta(9, { numero: '123' })).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await actualizarTarjeta(1, 9, 'Auto')).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await eliminarTarjeta(1, 9)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })
})
