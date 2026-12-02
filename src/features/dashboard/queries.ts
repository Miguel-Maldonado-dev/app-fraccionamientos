import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import type { Views } from '@/lib/supabase/types'

export async function getResumenFinanciero(
  supabase: SupabaseClient<Database>,
): Promise<Views<'resumen_financiero_completo'> | null> {
  const { data, error } = await supabase
    .from('resumen_financiero_completo')
    .select('*')
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el resumen financiero: ${error.message}`)
  return data
}

export type EstadoCuotasConteo = { alCorriente: number; morosos: number; total: number }

/** Unidades, al corriente y morosos con `resumen_domicilios` (mismo conteo que la pantalla de Domicilios). */
export async function contarEstadoCuotas(supabase: SupabaseClient<Database>): Promise<EstadoCuotasConteo> {
  const { data, error } = await supabase.rpc('resumen_domicilios', {}).maybeSingle()
  if (error) throw new Error(`No se pudo contar el estado de cuotas: ${error.message}`)
  return {
    alCorriente: Number(data?.al_corriente ?? 0),
    morosos: Number(data?.morosos ?? 0),
    total: Number(data?.total ?? 0),
  }
}
