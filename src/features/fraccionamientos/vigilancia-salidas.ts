import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'

/** Salida de la instalación habilitada para que vigilancia la abra desde caseta. */
export type SalidaVigilancia = { salidaId: string; nombre: string }

export const NOMBRE_SALIDA_MAX = 40
export const MSG_NOMBRE_SALIDA = `El nombre de cada salida debe tener entre 1 y ${NOMBRE_SALIDA_MAX} caracteres.`
export const MSG_SALIDA_VIGILANCIA_NO_EXISTE = 'Una de las salidas ya no existe en la instalación. Recarga la página.'
export const MSG_SALIDAS_REPETIDAS = 'Hay salidas repetidas.'

/** Salidas de vigilancia del fraccionamiento, en orden. */
export async function listSalidasVigilancia(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number,
): Promise<SalidaVigilancia[]> {
  const { data, error } = await supabase
    .from('vigilancia_salidas')
    .select('salida_id, nombre')
    .eq('fraccionamiento_id', fraccionamientoId)
    .order('orden')
    .order('id')
  if (error) throw new Error(error.message)
  return (data ?? []).map((s) => ({ salidaId: s.salida_id, nombre: s.nombre }))
}
