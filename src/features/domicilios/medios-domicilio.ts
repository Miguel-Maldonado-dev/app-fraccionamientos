import type { SupabaseClient } from '@supabase/supabase-js'
import type { MedioAcceso } from '@/lib/constants'
import type { Database } from '@/lib/supabase/database.types'

/**
 * Medios de acceso habilitados para un domicilio (`medios_domicilio`): los de su tipo de cuota o, si es
 * cuenta de servicio, todos los del fraccionamiento. Sin tipo de cuota y sin ser servicio: `[]`.
 */
export async function mediosDeDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<MedioAcceso[]> {
  const { data, error } = await supabase.rpc('medios_domicilio', { p_domicilio_id: domicilioId })
  if (error) throw new Error(error.message)
  return (data ?? []) as MedioAcceso[]
}
