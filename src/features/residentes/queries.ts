import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { Tables } from '@/lib/supabase/types'

export async function listResidentesDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<Tables<'residentes'>[]> {
  const { data, error } = await supabase
    .from('residentes')
    .select('*')
    .eq('domicilio_id', domicilioId)
    .order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los residentes: ${error.message}`)
  return data ?? []
}

/** Residente con la dirección de su domicilio (para la pantalla Residentes, con acciones). */
export type ResidenteConDomicilio = Tables<'residentes'> & { direccion: string | null }

/** Una página de residentes (`buscar_residentes`): búsqueda por nombre, teléfono o domicilio y filtro de domicilio. */
export async function listResidentesConDomicilio(
  supabase: SupabaseClient<Database>,
  filtros: { q: string; domicilioId?: number },
  pagina: number,
): Promise<Pagina<ResidenteConDomicilio>> {
  try {
    return await paginar(
      (a, b) =>
        supabase
          .rpc(
            'buscar_residentes',
            { p_q: filtros.q || undefined, p_domicilio_id: filtros.domicilioId },
            { count: 'exact' },
          )
          // `orden`: row_number por dirección natural (collation natural_es) e id, calculado en la RPC.
          .order('orden', { ascending: true })
          .range(a, b),
      pagina,
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los residentes: ${(e as Error).message}`)
  }
}

/** Máximo de residentes con acceso a la app por domicilio del fraccionamiento del usuario (RLS). */
export async function getMaxResidentesApp(supabase: SupabaseClient<Database>): Promise<number> {
  const { data, error } = await supabase.from('fraccionamientos').select('max_residentes_app').maybeSingle()
  if (error) throw new Error(`No se pudo leer el máximo de residentes con app: ${error.message}`)
  return data?.max_residentes_app ?? 5
}

export type DispositivoLigado = { user_id: string; nombre: string | null; ligado_en: string }

/** Dispositivos ligados de las cuentas dadas; RLS limita a administrador y tesorero del fraccionamiento. */
export async function listDispositivos(
  supabase: SupabaseClient<Database>,
  userIds: string[],
): Promise<DispositivoLigado[]> {
  if (userIds.length === 0) return []
  const { data, error } = await supabase
    .from('dispositivos_residente')
    .select('user_id, nombre, ligado_en')
    .in('user_id', userIds)
  if (error) throw new Error(`No se pudieron leer los dispositivos: ${error.message}`)
  return data ?? []
}
