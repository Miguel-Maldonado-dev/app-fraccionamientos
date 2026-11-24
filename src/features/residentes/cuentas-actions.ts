'use server'

import { ok, type ActionResult } from '@/lib/action-result'
import { createAdminClient } from '@/lib/supabase/admin'
import { normalizarTelefono } from './telefono'
import { runAction } from '@/lib/auth/run-action'
import { ROLES, ROLES_GESTION } from '@/lib/constants'
import {
  darAccesoAppEn,
  desligarDispositivoEn,
  quitarAccesoAppEn,
  restablecerPasswordResidenteEn,
  type DarAccesoInput,
  type ResultadoAcceso,
} from './acceso-app'

export async function darAccesoApp(
  residenteId: number,
  input: DarAccesoInput,
): Promise<ActionResult<ResultadoAcceso>> {
  return runAction(ROLES_GESTION, () => darAccesoAppEn(residenteId, input))
}

export async function quitarAccesoApp(residenteId: number): Promise<ActionResult> {
  return runAction(ROLES_GESTION, () => quitarAccesoAppEn(residenteId))
}

export async function restablecerPasswordResidente(residenteId: number, password: string): Promise<ActionResult> {
  return runAction(ROLES_GESTION, () => restablecerPasswordResidenteEn(residenteId, password))
}

export async function desligarDispositivo(residenteId: number): Promise<ActionResult> {
  return runAction([ROLES.ADMINISTRADOR], () => desligarDispositivoEn(residenteId))
}

/**
 * ¿El teléfono ya tiene cuenta de la app? Para avisar al dar de alta (se vinculará y la contraseña
 * se ignora). Solo responde sí/no; no revela de qué fraccionamiento es la cuenta.
 */
export async function telefonoTieneCuenta(telefono: string): Promise<ActionResult<boolean>> {
  return runAction(ROLES_GESTION, async () => {
    const tel = normalizarTelefono(telefono)
    if (tel === null) return ok(false)
    const { count, error } = await createAdminClient()
      .from('cuentas_residente')
      .select('user_id', { count: 'exact', head: true })
      .eq('telefono', tel)
    if (error) throw new Error(error.message)
    return ok((count ?? 0) > 0)
  })
}
