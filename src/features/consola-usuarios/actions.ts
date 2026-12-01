'use server'

import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { MSG_ERROR, runSuperAdminEstrictoAction } from '@/lib/auth/run-action'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { altaUsuario } from '@/features/usuarios/alta'
import { mensajeAltaFallida } from '@/features/usuarios/mensaje-alta'
import { MSG_NO_CAMBIAR_ROL_PROPIO, MSG_NO_DESACTIVAR_PROPIO, MSG_USUARIO_CONSOLA_NO_EXISTE } from './messages'
import {
  editarUsuarioConsolaSchema,
  nuevoUsuarioConsolaSchema,
  passwordConsolaSchema,
  type EditarUsuarioConsolaInput,
  type NuevoUsuarioConsolaInput,
} from './schemas'

const RUTA = '/admin/usuarios'

/*
 * Usuarios de la consola (super admin y soporte). Solo el super admin: `runSuperAdminEstrictoAction`.
 * El alta usa service role (como el resto de altas); estado y nombre pasan por RLS, que también
 * restringe los perfiles de consola al super admin.
 */

export async function crearUsuarioConsola(input: NuevoUsuarioConsolaInput): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    const parsed = nuevoUsuarioConsolaSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const { nombre, email, password, rol } = parsed.data
    const r = await altaUsuario(createAdminClient(), { fraccionamientoId: null, rol, nombre, email, password })
    if (!r.ok) return fail(mensajeAltaFallida(r.motivo))
    revalidatePath(RUTA)
    return ok(undefined)
  })
}

export async function actualizarUsuarioConsola(id: string, input: EditarUsuarioConsolaInput): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async (yo) => {
    const parsed = editarUsuarioConsolaSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const { nombre, rol } = parsed.data
    // RLS exige que el propio super admin conserve su rol; se avisa con un mensaje claro.
    if (id === yo.id && rol !== 'super_admin') return fail(MSG_NO_CAMBIAR_ROL_PROPIO)
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('perfiles')
      .update({ nombre, rol })
      .eq('id', id)
      .is('fraccionamiento_id', null)
      .select('id')
    if (error) throw new Error(error.message)
    if ((data ?? []).length === 0) return fail(MSG_USUARIO_CONSOLA_NO_EXISTE)
    revalidatePath(RUTA)
    return ok(undefined)
  })
}

export async function cambiarEstadoUsuarioConsola(id: string, activo: boolean): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async (yo) => {
    if (id === yo.id && !activo) return fail(MSG_NO_DESACTIVAR_PROPIO)
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('perfiles')
      .update({ activo })
      .eq('id', id)
      .is('fraccionamiento_id', null)
      .select('id')
    if (error) throw new Error(error.message)
    if ((data ?? []).length === 0) return fail(MSG_USUARIO_CONSOLA_NO_EXISTE)
    revalidatePath(RUTA)
    return ok(undefined)
  })
}

export async function restablecerPasswordConsola(id: string, password: string): Promise<ActionResult> {
  return runSuperAdminEstrictoAction(async () => {
    const parsed = passwordConsolaSchema.safeParse(password)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    // Solo usuarios de la consola: con el cliente del super admin (RLS) se confirma que existe.
    const supabase = await createClient()
    const { data: perfil, error: errPerfil } = await supabase
      .from('perfiles')
      .select('id')
      .eq('id', id)
      .is('fraccionamiento_id', null)
      .maybeSingle()
    if (errPerfil) throw new Error(errPerfil.message)
    if (!perfil) return fail(MSG_USUARIO_CONSOLA_NO_EXISTE)
    const { error } = await createAdminClient().auth.admin.updateUserById(id, { password: parsed.data })
    if (error) {
      console.error(`restablecerPasswordConsola: no se pudo cambiar la contraseña de ${id}`, error.message)
      return fail(MSG_ERROR)
    }
    return ok(undefined)
  })
}
