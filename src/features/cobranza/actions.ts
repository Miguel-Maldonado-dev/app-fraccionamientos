'use server'

import { revalidatePath } from 'next/cache'
import { esMetodoEnLinea, MSG_METODO_EN_LINEA } from '@/features/pagos/metodos'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { MSG_NO_PERMISO, runCobranzaAction, runSuperAdminEstrictoAction } from '@/lib/auth/run-action'
import { createClient } from '@/lib/supabase/server'
import { MSG_CUOTA_NO_EXISTE, MSG_FRACCIONAMIENTO_NO_EXISTE, MSG_PAGO_NO_EXISTE } from './messages'
import {
  cancelarCuotaSchema,
  crearCuotaSchema,
  pagoExtraSchema,
  generarCuotasSchema,
  mensualidadSchema,
  registrarPagoSchema,
  type CrearCuotaInput,
  type PagoExtraInput,
  type RegistrarPagoInput,
} from './schemas'

/*
 * Cobranza de la plataforma: solo super admin y cobranza (`runCobranzaAction`). Todas las escrituras van por
 * funciones de la base que vuelven a exigir el rol (`private.es_cobranza()`).
 */

const RUTA = '/admin/cobranza'

type ErrorRpc = { code?: string; message: string }

/** Mensajes de regla de negocio (P0001 / 22023) que lanzan las funciones y son seguros de mostrar. */
const MENSAJES_RPC = new Set([
  'La cuota no está pendiente',
  'Solo se cancelan cuotas pendientes',
  'Solo se reactivan cuotas canceladas',
  'El motivo es obligatorio',
  'Periodo inválido',
  'Mensualidad inválida',
  'El día de vencimiento debe estar entre 1 y 28',
  'Datos de pago incompletos',
  'La fecha de pago no puede ser futura',
  'El importe debe ser mayor a cero',
  'Ya existe la cuota de ese mes',
  'El fraccionamiento no tiene mensualidad',
  'Solo se eliminan cuotas canceladas',
  'El concepto debe tener entre 3 y 200 caracteres',
])

function mensajeDe(error: ErrorRpc, noExiste: string): string {
  if (error.code === '42501') return MSG_NO_PERMISO
  if (error.code === 'P0002') return noExiste
  if ((error.code === 'P0001' || error.code === '22023') && MENSAJES_RPC.has(error.message)) return error.message
  throw new Error(error.message)
}

function revalidar(fraccionamientoId?: number) {
  revalidatePath(RUTA)
  if (fraccionamientoId) revalidatePath(`${RUTA}/${fraccionamientoId}`)
}

export async function generarCuotasPlataforma(
  anio: number,
  mes: number,
): Promise<ActionResult<{ creadas: number; omitidas: number }>> {
  return runCobranzaAction(async () => {
    const parsed = generarCuotasSchema.safeParse({ anio, mes })
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('cobranza_generar_cuotas', { p_anio: parsed.data.anio, p_mes: parsed.data.mes })
    if (error) return fail(mensajeDe(error, MSG_FRACCIONAMIENTO_NO_EXISTE))
    const r = data as { creadas: number; omitidas: number }
    revalidatePath(RUTA, 'layout')
    return ok({ creadas: r.creadas, omitidas: r.omitidas })
  })
}

/** Cuota de un mes para un solo fraccionamiento (importe vacío ⇒ su mensualidad). */
export async function crearCuotaPlataforma(input: CrearCuotaInput): Promise<ActionResult<{ cuotaId: number }>> {
  return runCobranzaAction(async () => {
    const parsed = crearCuotaSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const { fraccionamientoId, anio, mes } = parsed.data
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('cobranza_crear_cuota', {
      p_fraccionamiento_id: fraccionamientoId,
      p_anio: anio,
      p_mes: mes,
    })
    if (error) return fail(mensajeDe(error, MSG_FRACCIONAMIENTO_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok({ cuotaId: data as number })
  })
}

export async function registrarPagoPlataforma(
  fraccionamientoId: number,
  input: RegistrarPagoInput,
): Promise<ActionResult<{ pagoId: number }>> {
  return runCobranzaAction(async () => {
    const parsed = registrarPagoSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const { cuotaId, fechaPago, metodoPagoId, referencia } = parsed.data
    const supabase = await createClient()
    if (await esMetodoEnLinea(supabase, metodoPagoId)) return fail(MSG_METODO_EN_LINEA)
    const { data, error } = await supabase.rpc('cobranza_registrar_pago', {
      p_cuota_id: cuotaId,
      p_fecha_pago: fechaPago,
      p_metodo_pago_id: metodoPagoId,
      p_referencia: referencia || undefined,
    })
    if (error) return fail(mensajeDe(error, MSG_CUOTA_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok({ pagoId: data })
  })
}

/** Solo el super admin (no cobranza): deshacer un pago ya aplicado. */
export async function eliminarPagoPlataforma(fraccionamientoId: number, pagoId: number): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    if (!Number.isSafeInteger(pagoId) || pagoId < 1) return fail(MSG_PAGO_NO_EXISTE)
    const supabase = await createClient()
    const { error } = await supabase.rpc('cobranza_eliminar_pago', { p_pago_id: pagoId })
    if (error) return fail(mensajeDe(error, MSG_PAGO_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}

export async function cancelarCuotaPlataforma(
  fraccionamientoId: number,
  cuotaId: number,
  motivo: string,
): Promise<ActionResult> {
  return runCobranzaAction(async () => {
    const parsed = cancelarCuotaSchema.safeParse({ cuotaId, motivo })
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const supabase = await createClient()
    const { error } = await supabase.rpc('cobranza_cancelar_cuota', {
      p_cuota_id: parsed.data.cuotaId,
      p_motivo: parsed.data.motivo,
    })
    if (error) return fail(mensajeDe(error, MSG_CUOTA_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}

export async function reactivarCuotaPlataforma(fraccionamientoId: number, cuotaId: number): Promise<ActionResult> {
  return runCobranzaAction(async () => {
    if (!Number.isSafeInteger(cuotaId) || cuotaId < 1) return fail(MSG_CUOTA_NO_EXISTE)
    const supabase = await createClient()
    const { error } = await supabase.rpc('cobranza_reactivar_cuota', { p_cuota_id: cuotaId })
    if (error) return fail(mensajeDe(error, MSG_CUOTA_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}

/** Solo el super admin (cobranza solo la consulta). */
export async function actualizarMensualidad(
  fraccionamientoId: number,
  mensualidad: number,
  diaVencimiento: number,
): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    const parsed = mensualidadSchema.safeParse({ fraccionamientoId, mensualidad, diaVencimiento })
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const supabase = await createClient()
    const { error } = await supabase.rpc('cobranza_actualizar_mensualidad', {
      p_fraccionamiento_id: parsed.data.fraccionamientoId,
      p_mensualidad: parsed.data.mensualidad,
      p_dia_vencimiento: parsed.data.diaVencimiento,
    })
    if (error) return fail(mensajeDe(error, MSG_FRACCIONAMIENTO_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}

/** Solo el super admin elimina por completo una cuota cancelada (para volver a crear ese mes). */
export async function eliminarCuotaPlataforma(fraccionamientoId: number, cuotaId: number): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    if (!Number.isSafeInteger(cuotaId) || cuotaId < 1) return fail(MSG_CUOTA_NO_EXISTE)
    const supabase = await createClient()
    const { error } = await supabase.rpc('cobranza_eliminar_cuota', { p_cuota_id: cuotaId })
    if (error) return fail(mensajeDe(error, MSG_CUOTA_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}

/** Pago extra (implementación, instalaciones extra, etc.): super admin y cobranza. */
export async function registrarPagoExtraPlataforma(input: PagoExtraInput): Promise<ActionResult<{ pagoId: number }>> {
  return runCobranzaAction(async () => {
    const parsed = pagoExtraSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const { fraccionamientoId, concepto, importe, fechaPago, metodoPagoId, referencia } = parsed.data
    const supabase = await createClient()
    if (await esMetodoEnLinea(supabase, metodoPagoId)) return fail(MSG_METODO_EN_LINEA)
    const { data, error } = await supabase.rpc('cobranza_registrar_pago_extra', {
      p_fraccionamiento_id: fraccionamientoId,
      p_concepto: concepto,
      p_importe: importe,
      p_fecha_pago: fechaPago,
      p_metodo_pago_id: metodoPagoId,
      p_referencia: referencia || undefined,
    })
    if (error) return fail(mensajeDe(error, MSG_FRACCIONAMIENTO_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok({ pagoId: data })
  })
}

/** Solo el super admin elimina pagos extra. */
export async function eliminarPagoExtraPlataforma(fraccionamientoId: number, pagoId: number): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    if (!Number.isSafeInteger(pagoId) || pagoId < 1) return fail(MSG_PAGO_NO_EXISTE)
    const supabase = await createClient()
    const { error } = await supabase.rpc('cobranza_eliminar_pago_extra', { p_pago_id: pagoId })
    if (error) return fail(mensajeDe(error, MSG_PAGO_NO_EXISTE))
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}
