import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import type { Tables } from '@/lib/supabase/types'

/** Número de acceso con el nombre del residente de quien sale (`null` = alta manual). */
export type TelefonoConResidente = Tables<'telefonos_acceso'> & { residentes: { nombre: string } | null }

export async function listTelefonos(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<TelefonoConResidente[]> {
  const { data, error } = await supabase
    .from('telefonos_acceso')
    .select('*, residentes(nombre)')
    .eq('domicilio_id', domicilioId)
    .order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los teléfonos de acceso: ${error.message}`)
  return data ?? []
}

export async function listTarjetas(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<Tables<'tarjetas_acceso'>[]> {
  const { data, error } = await supabase
    .from('tarjetas_acceso')
    .select('*')
    .eq('domicilio_id', domicilioId)
    .order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer las tarjetas de acceso: ${error.message}`)
  return data ?? []
}

/** Cuántos controles tiene el domicilio (para avisar cuántos se ocultan al cambiar el tipo de cuota). */
export async function contarControles(supabase: SupabaseClient<Database>, domicilioId: number): Promise<number> {
  const { count, error } = await supabase
    .from('controles_acceso')
    .select('id', { count: 'exact', head: true })
    .eq('domicilio_id', domicilioId)
  if (error) throw new Error(`No se pudieron contar los controles de acceso: ${error.message}`)
  return count ?? 0
}
