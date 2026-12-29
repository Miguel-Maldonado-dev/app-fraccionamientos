'use server'

import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runAction, runSuperAdminAction } from '@/lib/auth/run-action'
import { createClient } from '@/lib/supabase/server'
import { instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import { revalidar } from '@/features/accesos/revalidar'
import { ROLES } from '@/lib/constants'
import { MSG_ACCESO_YA_EN_ESTADO } from './messages'
import {
  actualizarDomicilioEn,
  cambiarPerfilServicioEn,
  crearCuentaServicioEn,
  crearDomicilioEn,
  eliminarDomicilioEn,
} from './mutaciones'
import { getResumenEliminar, type ResumenEliminar } from './queries'
import type { CuentaServicioInput, DomicilioInput } from './schemas'

export async function crearDomicilio(input: DomicilioInput): Promise<ActionResult<{ id: number }>> {
  return runAction([ROLES.ADMINISTRADOR], (user) => crearDomicilioEn(null, user.id, input))
}

/**
 * Crea una cuenta de servicio. Sin `fraccionamientoId` la crea el administrador en su fraccionamiento;
 * con él, el super admin en ese fraccionamiento (la consola lo liga con `bind`).
 */
export async function crearCuentaServicio(
  input: CuentaServicioInput,
  fraccionamientoId?: number,
): Promise<ActionResult<{ id: number }>> {
  if (fraccionamientoId !== undefined) {
    return runSuperAdminAction((admin) => crearCuentaServicioEn(fraccionamientoId, admin.id, input))
  }
  return runAction([ROLES.ADMINISTRADOR], (user) => crearCuentaServicioEn(null, user.id, input))
}

/** Cambia el perfil de acceso de una cuenta de servicio de su fraccionamiento. Solo administrador. */
export async function cambiarPerfilServicio(
  domicilioId: number,
  perfilId: string,
  perfilNombre: string,
): Promise<ActionResult> {
  return runAction([ROLES.ADMINISTRADOR], () => cambiarPerfilServicioEn(null, domicilioId, perfilId, perfilNombre))
}

export async function actualizarDomicilio(id: number, input: DomicilioInput): Promise<ActionResult> {
  return runAction([ROLES.ADMINISTRADOR], () => actualizarDomicilioEn(null, id, input))
}

/** Lo que se borraría con el domicilio (para el diálogo de confirmación). Solo administrador. */
export async function resumenEliminarDomicilio(id: number): Promise<ActionResult<ResumenEliminar | null>> {
  return runAction([ROLES.ADMINISTRADOR], async () => {
    const supabase = await createClient()
    return ok(await getResumenEliminar(supabase, id))
  })
}

/** Solo administrador; con pagos registrados no se puede. */
export async function eliminarDomicilio(id: number): Promise<ActionResult> {
  return runAction([ROLES.ADMINISTRADOR], () => eliminarDomicilioEn(null, id))
}

/** Ajuste manual de acceso: 'activo' | 'inactivo' | null (quitar el ajuste). Solo administrador. */
export async function forzarAcceso(domicilioId: number, valor: 'activo' | 'inactivo' | null): Promise<ActionResult> {
  return runAction([ROLES.ADMINISTRADOR], async () => {
    if (valor !== null && valor !== 'activo' && valor !== 'inactivo') return fail('Valor de acceso no válido.')
    const supabase = await createClient()
    const { error } = await supabase.rpc('forzar_acceso', {
      p_domicilio_id: domicilioId,
      // La función acepta null para quitar el ajuste; el tipo generado no lo refleja.
      p_valor: valor as string,
    })
    if (error) {
      if (error.code === 'P0001') return fail(MSG_ACCESO_YA_EN_ESTADO)
      throw new Error(error.message)
    }
    const inst = await instalacionDe(supabase, null)
    if (inst) dispararSincronizacion(inst.fid)
    revalidar(null, domicilioId)
    return ok(undefined)
  })
}
