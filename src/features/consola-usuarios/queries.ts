import type { SupabaseClient } from '@supabase/supabase-js'
import type { RolPlataforma } from '@/lib/constants'
import type { Database } from '@/lib/supabase/types'

export type UsuarioConsola = { id: string; nombre: string; email: string; rol: RolPlataforma; activo: boolean }

/** Usuarios de la consola: perfiles sin fraccionamiento (super admin y soporte). */
export async function listUsuariosConsola(supabase: SupabaseClient<Database>): Promise<UsuarioConsola[]> {
  const { data, error } = await supabase
    .from('perfiles')
    .select('id, nombre, email, rol, activo')
    .is('fraccionamiento_id', null)
    .order('nombre', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los usuarios de la consola: ${error.message}`)
  return (data ?? []) as UsuarioConsola[]
}
