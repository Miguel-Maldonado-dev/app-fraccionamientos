import { beforeEach, describe, expect, test, vi } from 'vitest'
import { revalidatePath } from 'next/cache'
import { getCurrentUser, getTenantContext } from '@/lib/auth/tenant-context'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { todayISO } from '@/lib/dates'
import { createClient } from '@/lib/supabase/server'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { encolar, instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import { actualizarDomicilio, cambiarPerfilServicio, crearCuentaServicio, crearDomicilio, eliminarDomicilio, forzarAcceso, resumenEliminarDomicilio } from './actions'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/residentes/telefono-acceso', () => ({ registrarTelefonosDomicilio: vi.fn() }))
const eliminarCuentaSiSinDomicilios = vi.hoisted(() => vi.fn())
vi.mock('@/features/residentes/cuentas', () => ({ eliminarCuentaSiSinDomicilios }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ admin: true }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/tenant-context')>()),
  getCurrentUser: vi.fn(),
  getTenantContext: vi.fn(),
}))
vi.mock('@/features/sincronizacion/cola', () => ({ encolar: vi.fn(), instalacionDe: vi.fn().mockResolvedValue(null) }))
vi.mock('@/features/sincronizacion/disparar', () => ({ dispararSincronizacion: vi.fn() }))

const user = { id: 'u1', email: 'a@b.c', userName: 'Ana', roleName: 'administrador', isActive: true }
const input = { direccion: 'lago 1', fechaAlta: '2026-01-01', observaciones: '' }

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentUser).mockResolvedValue(user as never)
})

describe('crearDomicilio', () => {
  test('rechaza duplicado', async () => {
    const info = fakeQuery({ data: [{ id: 1 }] })
    const domicilios = fakeQuery()
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios_info: info, domicilios }) as never,
    )
    const r = await crearDomicilio(input)
    expect(r).toEqual({ ok: false, error: 'Este domicilio ya se encuentra registrado.' })
    expect(callsOf(domicilios, 'insert')).toHaveLength(0)
    expect(callsOf(info, 'eq')[0].args).toEqual(['direccion', 'LAGO 1'])
  })

  test('al llegar al tope de domicilios devuelve el aviso de la base', async () => {
    const domicilios = fakeQuery({
      error: { code: 'P0001', message: 'Este fraccionamiento ya tiene el máximo de domicilios (150).' },
    })
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios_info: fakeQuery({ data: [] }), domicilios }) as never,
    )
    expect(await crearDomicilio(input)).toEqual({
      ok: false,
      error: 'Este fraccionamiento ya tiene el máximo de domicilios (150).',
    })
  })

  test('inserta con created_by y concepto', async () => {
    const domicilios = fakeQuery({ data: { id: 7 } })
    const concepto = fakeQuery()
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios_info: fakeQuery({ data: [] }), domicilios, domicilio_concepto: concepto }) as never,
    )
    const r = await crearDomicilio({ ...input, conceptoId: '2' })
    expect(r).toEqual({ ok: true, data: { id: 7 } })
    expect(callsOf(domicilios, 'insert')[0].args).toEqual([
      { direccion: 'LAGO 1', fecha_alta: '2026-01-01', observaciones: null, created_by: 'u1' },
    ])
    expect(callsOf(concepto, 'insert')[0].args).toEqual([{ domicilio_id: 7, concepto_id: 2 }])
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios')
  })

  test('sin concepto no toca domicilio_concepto', async () => {
    const concepto = fakeQuery()
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({
        domicilios_info: fakeQuery({ data: [] }),
        domicilios: fakeQuery({ data: { id: 7 } }),
        domicilio_concepto: concepto,
      }) as never,
    )
    const r = await crearDomicilio(input)
    expect(r.ok).toBe(true)
    expect(concepto.calls).toHaveLength(0)
  })

  test('cualquier rol autenticado puede crear', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios_info: fakeQuery({ data: [] }), domicilios: fakeQuery({ data: { id: 1 } }) }) as never,
    )
    expect((await crearDomicilio(input)).ok).toBe(true)
  })

  test('devuelve el primer error de validación', async () => {
    const r = await crearDomicilio({ ...input, direccion: ' ' })
    expect(r).toEqual({ ok: false, error: 'La dirección es obligatoria' })
  })
})

describe('actualizarDomicilio', () => {
  test('hace update y crea domicilio_concepto si no existe', async () => {
    const domicilios = fakeQuery({ data: { direccion: 'LAGO 1', observaciones: null } })
    const concepto = fakeQuery({ data: null })
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios, domicilio_concepto: concepto }) as never,
    )
    const r = await actualizarDomicilio(5, { ...input, conceptoId: 3 })
    expect(r.ok).toBe(true)
    expect(callsOf(domicilios, 'update')[0].args).toEqual([
      { direccion: 'LAGO 1', fecha_alta: '2026-01-01', observaciones: null },
    ])
    expect(callsOf(domicilios, 'eq')[0].args).toEqual(['id', 5])
    expect(callsOf(concepto, 'insert')[0].args).toEqual([{ domicilio_id: 5, concepto_id: 3 }])
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios')
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/5')
  })

  test('actualiza domicilio_concepto existente', async () => {
    const concepto = fakeQuery({ data: { id: 9, domicilio_id: 5, concepto_id: 1 } })
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({
        domicilios: fakeQuery({ data: { direccion: 'LAGO 1', observaciones: null } }),
        domicilio_concepto: concepto,
      }) as never,
    )
    const r = await actualizarDomicilio(5, { ...input, conceptoId: 3 })
    expect(r.ok).toBe(true)
    expect(callsOf(concepto, 'update')[0].args).toEqual([{ concepto_id: 3 }])
    expect(callsOf(concepto, 'eq').at(-1)!.args).toEqual(['id', 9])
    expect(callsOf(concepto, 'insert')).toHaveLength(0)
  })
})

describe('permisos', () => {
  test('un tesorero no puede crear ni actualizar domicilios', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName: 'tesorero' } as never)
    expect(await crearDomicilio(input)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(await actualizarDomicilio(1, input)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })
})

describe('forzarAcceso', () => {
  test('mapea P0001 al mensaje de estado repetido', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: 'P0001', message: 'x' } })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({}, { rpc }) as never)
    const r = await forzarAcceso(5, 'activo')
    expect(r).toEqual({ ok: false, error: 'El acceso ya está en ese estado' })
    expect(rpc).toHaveBeenCalledWith('forzar_acceso', { p_domicilio_id: 5, p_valor: 'activo' })
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('solo administrador', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName: 'tesorero' } as never)
    const rpc = vi.fn()
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({}, { rpc }) as never)
    const r = await forzarAcceso(5, 'activo')
    expect(r).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(rpc).not.toHaveBeenCalled()
  })

  test('éxito dispara sincronización si hay instalación', async () => {
    vi.mocked(instalacionDe).mockResolvedValueOnce({ fid: 3, instalacionId: 'i' })
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({}, { rpc }) as never)
    expect(await forzarAcceso(5, null)).toEqual({ ok: true, data: undefined })
    expect(dispararSincronizacion).toHaveBeenCalledWith(3)
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/5')
  })
})

describe('eliminarDomicilio', () => {
  function montar(data: unknown, error: unknown = null, cuentas: { user_id: string }[] = []) {
    const rpc = vi.fn().mockResolvedValue({ data, error })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ residentes: fakeQuery({ data: cuentas }) }, { rpc }) as never)
    return { rpc }
  }

  test('borra el usuario de Auth de los residentes que solo tenían este domicilio', async () => {
    eliminarCuentaSiSinDomicilios.mockResolvedValue(true)
    montar(false, null, [{ user_id: 'u1' }, { user_id: 'u2' }, { user_id: 'u1' }])
    expect((await eliminarDomicilio(5)).ok).toBe(true)
    expect(eliminarCuentaSiSinDomicilios.mock.calls.map((c) => c[1])).toEqual(['u1', 'u2'])
  })

  test('si el borrado del domicilio falla, no toca cuentas', async () => {
    montar(null, { code: 'P0001', message: 'x' }, [{ user_id: 'u1' }])
    await eliminarDomicilio(5)
    expect(eliminarCuentaSiSinDomicilios).not.toHaveBeenCalled()
  })

  test('con pagos (P0001) no borra y da el mensaje', async () => {
    montar(null, { code: 'P0001', message: 'x' })
    const r = await eliminarDomicilio(5)
    expect(r).toEqual({ ok: false, error: 'Este domicilio tiene pagos registrados y no se puede eliminar.' })
    expect(dispararSincronizacion).not.toHaveBeenCalled()
    expect(revalidatePath).not.toHaveBeenCalled()
  })

  test('la FK de pagos (23503) da el mismo mensaje', async () => {
    montar(null, { code: '23503', message: 'fk' })
    const r = await eliminarDomicilio(5)
    expect(r).toEqual({ ok: false, error: 'Este domicilio tiene pagos registrados y no se puede eliminar.' })
  })

  test('sin pagos con tarea encolada (borrar titular) dispara la sincronización', async () => {
    vi.mocked(instalacionDe).mockResolvedValueOnce({ fid: 3, instalacionId: 'i1' })
    const { rpc } = montar(true)
    const r = await eliminarDomicilio(5)
    expect(r).toEqual({ ok: true, data: undefined })
    expect(rpc).toHaveBeenCalledWith('eliminar_domicilio', { p_domicilio_id: 5 })
    expect(encolar).not.toHaveBeenCalled()
    expect(dispararSincronizacion).toHaveBeenCalledWith(3)
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios')
  })

  test('sin titular (no encoló) no dispara la sincronización', async () => {
    montar(false)
    expect((await eliminarDomicilio(5)).ok).toBe(true)
    expect(instalacionDe).not.toHaveBeenCalled()
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('tesorero no tiene permiso', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName: 'tesorero' } as never)
    const r = await eliminarDomicilio(5)
    expect(r).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })

  test.each(['42501', 'P0002'])('%s (otro fraccionamiento o inexistente): no encontrado', async (code) => {
    montar(null, { code, message: 'x' })
    expect(await eliminarDomicilio(5)).toEqual({ ok: false, error: 'El domicilio ya no existe. Recarga la página.' })
  })
})

describe('resumenEliminarDomicilio', () => {
  const fila = { residentes: 1, cuotas: 2, tarjetas: 0, controles: 0, pin: false, pagos: false }

  test('administrador lee el resumen por RPC', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: [fila], error: null })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({}, { rpc }) as never)
    expect(await resumenEliminarDomicilio(5)).toEqual({ ok: true, data: fila })
    expect(rpc).toHaveBeenCalledWith('resumen_eliminar_domicilio', { p_domicilio_id: 5 })
  })

  test('tesorero no tiene permiso', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName: 'tesorero' } as never)
    expect(await resumenEliminarDomicilio(5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })
})

describe('crearCuentaServicio', () => {
  const cuenta = { nombre: 'Basura', perfilId: '3f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f', perfilNombre: 'Servicios' }
  const hoy = todayISO()

  test('rechaza a residente y vigilancia sin tocar la base', async () => {
    for (const roleName of ['tesorero', 'vigilancia', 'comite']) {
      vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName } as never)
      expect(await crearCuentaServicio(cuenta)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    }
    expect(createClient).not.toHaveBeenCalled()
  })

  test('administrador inserta con los campos exactos y revalida', async () => {
    const domicilios = fakeQuery({ data: { id: 9 } })
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios_info: fakeQuery({ data: [] }), domicilios }) as never,
    )
    expect(await crearCuentaServicio(cuenta)).toEqual({ ok: true, data: { id: 9 } })
    expect(callsOf(domicilios, 'insert')[0].args).toEqual([
      {
        direccion: 'Basura',
        fecha_alta: hoy,
        es_servicio: true,
        perfil_servicio_id: cuenta.perfilId,
        perfil_servicio_nombre: 'Servicios',
        created_by: 'u1',
      },
    ])
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios')
  })

  test('nombre repetido devuelve el aviso', async () => {
    const domicilios = fakeQuery()
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios_info: fakeQuery({ data: [{ id: 1 }] }), domicilios }) as never,
    )
    expect(await crearCuentaServicio(cuenta)).toEqual({
      ok: false,
      error: 'Ya existe un domicilio o cuenta con ese nombre',
    })
    expect(callsOf(domicilios, 'insert')).toHaveLength(0)
  })

  test('super admin con fraccionamientoId inserta en ese fraccionamiento', async () => {
    vi.mocked(getTenantContext).mockResolvedValue({
      userId: 'u0',
      email: 'root@x.mx',
      perfil: { nombre: 'Root', email: 'root@x.mx', rol: 'super_admin', activo: true, fraccionamientoId: null },
    } as never)
    const domicilios = [fakeQuery({ data: [] }), fakeQuery({ data: { id: 12 } })]
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ domicilios }) as never)
    expect(await crearCuentaServicio(cuenta, 5)).toEqual({ ok: true, data: { id: 12 } })
    expect(callsOf(domicilios[1], 'insert')[0].args[0]).toMatchObject({ fraccionamiento_id: 5, es_servicio: true, created_by: 'u0' })
    expect(revalidatePath).toHaveBeenCalledWith('/admin/fraccionamientos/5')
  })

  test('un administrador no puede apuntar a otro fraccionamiento', async () => {
    vi.mocked(getTenantContext).mockResolvedValue(null)
    expect(await crearCuentaServicio(cuenta, 5)).toMatchObject({ ok: false })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('valida la entrada', async () => {
    expect((await crearCuentaServicio({ ...cuenta, nombre: ' ' })).ok).toBe(false)
  })
})

describe('cambiarPerfilServicio', () => {
  const PERFIL = '3f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f'

  test('solo administrador', async () => {
    for (const roleName of ['tesorero', 'vigilancia', 'comite']) {
      vi.mocked(getCurrentUser).mockResolvedValue({ ...user, roleName } as never)
      expect(await cambiarPerfilServicio(5, PERFIL, 'Servicios')).toEqual({ ok: false, error: MSG_NO_PERMISO })
    }
    expect(createClient).not.toHaveBeenCalled()
  })

  test('administrador actualiza el perfil de su cuenta de servicio y revalida', async () => {
    const update = fakeQuery({ data: [{ id: 5 }] })
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios: [fakeQuery({ data: { es_servicio: true, perfil_servicio_id: PERFIL } }), update] }) as never,
    )
    expect(await cambiarPerfilServicio(5, PERFIL, 'Servicios')).toEqual({ ok: true, data: undefined })
    expect(callsOf(update, 'update')[0].args).toEqual([{ perfil_servicio_id: PERFIL, perfil_servicio_nombre: 'Servicios' }])
    expect(revalidatePath).toHaveBeenCalledWith('/domicilios/5')
  })

  test('rechaza un domicilio normal', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ domicilios: fakeQuery({ data: { es_servicio: false, perfil_servicio_id: null } }) }) as never,
    )
    expect((await cambiarPerfilServicio(5, PERFIL, 'Servicios')).ok).toBe(false)
  })
})

