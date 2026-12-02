import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { Views } from '@/lib/supabase/types'

export type FiltrosUsuarios = { activos: boolean; q: string; fraccionamientoId?: number }

/** Una página de usuarios (`buscar_usuarios`): estado y búsqueda por nombre o email en el servidor. */
export async function listUsuarios(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosUsuarios,
  pagina: number,
): Promise<Pagina<Views<'users_info'>>> {
  try {
    return await paginar(
      (a, b) =>
        supabase
          .rpc(
            'buscar_usuarios',
            {
              p_activos: filtros.activos,
              p_q: filtros.q || undefined,
              // En la app, RLS ya limita al propio fraccionamiento; la consola del super admin filtra aquí.
              p_fraccionamiento_id: filtros.fraccionamientoId,
            },
            { count: 'exact' },
          )
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(a, b),
      pagina,
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los usuarios: ${(e as Error).message}`)
  }
}
