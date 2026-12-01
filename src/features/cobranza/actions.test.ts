import { beforeEach, describe, expect, test, vi } from 'vitest'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { createClient } from '@/lib/supabase/server'
import { esMetodoEnLinea, MSG_METODO_EN_LINEA } from '@/features/pagos/metodos'
import {
  actualizarMensualidad,
  cancelarCuotaPlataforma,
  crearCuotaPlataforma,
  eliminarCuotaPlataforma,
  eliminarPagoExtraPlataforma,
  registrarPagoExtraPlataforma,
  eliminarPagoPlataforma,
  generarCuotasPlataforma,
  reactivarCuotaPlataforma,
  registrarPagoPlataforma,
} from './actions'

const getTenantContext = vi.fn()
const rpc = vi.fn()
vi.mock('@/features/pagos/metodos', async (orig) => ({
  ...(await orig<typeof import('@/features/pagos/metodos')>()),
  esMetodoEnLinea: vi.fn(async () => false),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/tenant-context')>()),
  getTenantContext: () => getTenantContext(),
}))

type RolPrueba = 'super_admin' | 'soporte' | 'cobranza' | 'administrador'
const ctx = (rol: RolPrueba) => ({
  userId: 'yo',
  email: 'yo@x.mx',
  perfil: { nombre: 'Yo', email: 'yo@x.mx', rol, activo: true, fraccionamientoId: rol === 'administrador' ? 1 : null },
  fraccionamiento: rol === 'administrador' ? { id: 1, nombre: 'F' } : null,
})

beforeEach(() => {
  vi.clearAllMocks()
  getTenantContext.mockResolvedValue(ctx('cobranza'))
  rpc.mockResolvedValue({ data: null, error: null })
  vi.mocked(createClient).mockResolvedValue({ rpc } as never)
})

describe('acciones de cobranza', () => {
  test.each(['soporte', 'administrador'] as const)('%s no puede usar ninguna acción', async (rol) => {
    getTenantContext.mockResolvedValue(ctx(rol))
    const r = { ok: false, error: MSG_NO_PERMISO }
    expect(await generarCuotasPlataforma(2026, 11)).toEqual(r)
    expect(await registrarPagoPlataforma(1, { cuotaId: 1, fechaPago: '2026-11-01', metodoPagoId: 1 })).toEqual(r)
    expect(await eliminarPagoPlataforma(1, 1)).toEqual(r)
    expect(await cancelarCuotaPlataforma(1, 1, 'motivo')).toEqual(r)
    expect(await reactivarCuotaPlataforma(1, 1)).toEqual(r)
    expect(await actualizarMensualidad(1, 100, 5)).toEqual(r)
    expect(createClient).not.toHaveBeenCalled()
  })

  test('crea la cuota individual con el importe indicado o la mensualidad', async () => {
    rpc.mockResolvedValue({ data: 31, error: null })
    expect(await crearCuotaPlataforma({ fraccionamientoId: 4, anio: 2026, mes: 12 })).toEqual({
      ok: true,
      data: { cuotaId: 31 },
    })
    // Sin importe: la base usa la mensualidad.
    expect(rpc).toHaveBeenCalledWith('cobranza_crear_cuota', { p_fraccionamiento_id: 4, p_anio: 2026, p_mes: 12 })
  })

  test('cuota individual duplicada ⇒ mensaje claro', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Ya existe la cuota de ese mes' } })
    expect(await crearCuotaPlataforma({ fraccionamientoId: 4, anio: 2026, mes: 12 })).toEqual({
      ok: false,
      error: 'Ya existe la cuota de ese mes',
    })
  })

  test('soporte no crea cuotas individuales', async () => {
    getTenantContext.mockResolvedValue(ctx('soporte'))
    expect(await crearCuotaPlataforma({ fraccionamientoId: 4, anio: 2026, mes: 12 })).toEqual({
      ok: false,
      error: MSG_NO_PERMISO,
    })
  })

  test('cobranza no elimina pagos; el super admin sí', async () => {
    expect(await eliminarPagoPlataforma(1, 8)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(rpc).not.toHaveBeenCalled()
    getTenantContext.mockResolvedValue(ctx('super_admin'))
    expect((await eliminarPagoPlataforma(1, 8)).ok).toBe(true)
    expect(rpc).toHaveBeenCalledWith('cobranza_eliminar_pago', { p_pago_id: 8 })
  })

  test.each(['super_admin', 'cobranza'] as const)('%s genera cuotas y recibe el resumen', async (rol) => {
    getTenantContext.mockResolvedValue(ctx(rol))
    rpc.mockResolvedValue({ data: { creadas: 2, omitidas: 1 }, error: null })
    expect(await generarCuotasPlataforma(2026, 11)).toEqual({ ok: true, data: { creadas: 2, omitidas: 1 } })
    expect(rpc).toHaveBeenCalledWith('cobranza_generar_cuotas', { p_anio: 2026, p_mes: 11 })
  })

  test('valida el periodo antes de llamar a la base', async () => {
    expect((await generarCuotasPlataforma(2026, 13)).ok).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })

  test('registrar pago manda la referencia vacía como nula', async () => {
    rpc.mockResolvedValue({ data: 9, error: null })
    const r = await registrarPagoPlataforma(3, { cuotaId: 5, fechaPago: '2026-11-02', metodoPagoId: 2, referencia: '  ' })
    expect(r).toEqual({ ok: true, data: { pagoId: 9 } })
    expect(rpc).toHaveBeenCalledWith('cobranza_registrar_pago', {
      p_cuota_id: 5,
      p_fecha_pago: '2026-11-02',
      p_metodo_pago_id: 2,
      p_referencia: undefined,
    })
  })

  test('rechaza el método Tarjeta (en línea) sin llamar a la base', async () => {
    vi.mocked(esMetodoEnLinea).mockResolvedValue(true)
    expect(await registrarPagoPlataforma(3, { cuotaId: 5, fechaPago: '2026-11-02', metodoPagoId: 9 })).toEqual({ ok: false, error: MSG_METODO_EN_LINEA })
    expect(
      await registrarPagoExtraPlataforma({ fraccionamientoId: 1, concepto: 'Implementación', importe: 100, fechaPago: '2026-01-15', metodoPagoId: 9 }),
    ).toEqual({ ok: false, error: MSG_METODO_EN_LINEA })
    expect(rpc).not.toHaveBeenCalled()
    vi.mocked(esMetodoEnLinea).mockResolvedValue(false)
  })

  test('muestra el mensaje de negocio de la base (cuota cancelada)', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'La cuota no está pendiente' } })
    expect(await registrarPagoPlataforma(3, { cuotaId: 5, fechaPago: '2026-11-02', metodoPagoId: 2 })).toEqual({
      ok: false,
      error: 'La cuota no está pendiente',
    })
  })

  test('cancelar exige motivo', async () => {
    expect((await cancelarCuotaPlataforma(1, 1, ' ')).ok).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })

  test('día de vencimiento fuera de 1..28 se rechaza sin llamar a la base', async () => {
    getTenantContext.mockResolvedValue(ctx('super_admin'))
    expect(await actualizarMensualidad(1, 1500, 31)).toEqual({
      ok: false,
      error: 'El día de vencimiento debe estar entre 1 y 28',
    })
    expect(rpc).not.toHaveBeenCalled()
  })

  test('cobranza no cambia la mensualidad (solo la consulta)', async () => {
    expect(await actualizarMensualidad(1, 1500, 5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(rpc).not.toHaveBeenCalled()
  })

  test('mensualidad negativa se rechaza; se redondea a centavos', async () => {
    getTenantContext.mockResolvedValue(ctx('super_admin'))
    expect((await actualizarMensualidad(1, -1, 5)).ok).toBe(false)
    expect(await actualizarMensualidad(1, 1500.555, 5)).toEqual({ ok: true, data: undefined })
    expect(rpc).toHaveBeenCalledWith('cobranza_actualizar_mensualidad', { p_fraccionamiento_id: 1, p_mensualidad: 1500.56, p_dia_vencimiento: 5 })
  })
})

describe('fecha de pago', () => {
  test('rechaza una fecha futura sin llamar a la base', async () => {
    const r = await registrarPagoPlataforma(3, { cuotaId: 5, fechaPago: '2999-01-01', metodoPagoId: 2 })
    expect(r).toEqual({ ok: false, error: 'La fecha de pago no puede ser futura' })
    expect(rpc).not.toHaveBeenCalled()
  })
})

describe('eliminar cuota y pagos extra', () => {
  test('cobranza y soporte no eliminan cuotas ni pagos extra; el super admin sí', async () => {
    for (const rol of ['cobranza', 'soporte'] as const) {
      getTenantContext.mockResolvedValue(ctx(rol))
      expect(await eliminarCuotaPlataforma(1, 5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
      expect(await eliminarPagoExtraPlataforma(1, 5)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    }
    expect(rpc).not.toHaveBeenCalled()
    getTenantContext.mockResolvedValue(ctx('super_admin'))
    expect(await eliminarCuotaPlataforma(1, 5)).toEqual({ ok: true, data: undefined })
    expect(rpc).toHaveBeenCalledWith('cobranza_eliminar_cuota', { p_cuota_id: 5 })
    expect(await eliminarPagoExtraPlataforma(1, 6)).toEqual({ ok: true, data: undefined })
    expect(rpc).toHaveBeenCalledWith('cobranza_eliminar_pago_extra', { p_pago_id: 6 })
  })

  test('mensaje claro al eliminar una cuota no cancelada', async () => {
    getTenantContext.mockResolvedValue(ctx('super_admin'))
    rpc.mockResolvedValue({ data: null, error: { code: 'P0001', message: 'Solo se eliminan cuotas canceladas' } })
    expect(await eliminarCuotaPlataforma(1, 5)).toEqual({ ok: false, error: 'Solo se eliminan cuotas canceladas' })
  })

  test('cobranza registra un pago extra; valida concepto y fecha', async () => {
    rpc.mockResolvedValue({ data: 3, error: null })
    const base = { fraccionamientoId: 1, concepto: ' Implementación ', importe: 5000.006, fechaPago: '2026-01-15', metodoPagoId: 1 }
    expect(await registrarPagoExtraPlataforma(base)).toEqual({ ok: true, data: { pagoId: 3 } })
    expect(rpc).toHaveBeenCalledWith('cobranza_registrar_pago_extra', {
      p_fraccionamiento_id: 1,
      p_concepto: 'Implementación',
      p_importe: 5000.01,
      p_fecha_pago: '2026-01-15',
      p_metodo_pago_id: 1,
      p_referencia: undefined,
    })
    rpc.mockClear()
    expect((await registrarPagoExtraPlataforma({ ...base, concepto: 'x' })).ok).toBe(false)
    expect((await registrarPagoExtraPlataforma({ ...base, fechaPago: '2999-01-01' })).ok).toBe(false)
    expect(rpc).not.toHaveBeenCalled()
  })
})
