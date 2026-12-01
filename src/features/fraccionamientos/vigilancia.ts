import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import * as api from '@/lib/access-core'
import type { Database } from '@/lib/supabase/database.types'

export const NOMBRE_TITULAR_VIGILANCIA = 'Vigilancia WEADMI'

/** `titular-perdido`: hay id guardado pero el titular ya no existe en access-core (hay que recrearlo). */
export type EstadoVigilancia = 'sin-configurar' | 'listo' | 'error' | 'titular-perdido'

export type ConfigVigilancia = {
  titularId: string | null
  perfilId: string | null
  estado: EstadoVigilancia
}

export async function getConfigVigilanciaDb(supabase: SupabaseClient<Database>, fraccionamientoId: number) {
  const { data, error } = await supabase
    .from('fraccionamientos')
    .select('instalacion_id, titular_vigilancia_id, perfil_vigilancia_id')
    .eq('id', fraccionamientoId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

/**
 * Estado de la configuración: "listo" solo si el titular existe y access-core confirma que está en el perfil
 * guardado (y en ningún otro). Si access-core no responde o no coincide, "error".
 */
export async function estadoVigilancia(
  instalacionId: string | null,
  titularId: string | null,
  perfilId: string | null,
): Promise<EstadoVigilancia> {
  if (!instalacionId || !titularId) return 'sin-configurar'
  try {
    await api.obtenerTitular(instalacionId, titularId)
  } catch (e) {
    if (e instanceof api.AccessCoreError && e.status === 404) return 'titular-perdido'
    console.error(e)
    return 'error'
  }
  if (!perfilId) return 'sin-configurar'
  try {
    const perfiles = await api.listarPerfiles(instalacionId)
    const con = perfiles.filter((p) => p.holder_ids.includes(titularId)).map((p) => p.id)
    return con.length === 1 && con[0] === perfilId ? 'listo' : 'error'
  } catch (e) {
    console.error(e)
    return 'error'
  }
}

export async function getConfigVigilancia(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number,
): Promise<ConfigVigilancia> {
  const f = await getConfigVigilanciaDb(supabase, fraccionamientoId)
  const titularId = f?.titular_vigilancia_id ?? null
  const perfilId = f?.perfil_vigilancia_id ?? null
  return { titularId, perfilId, estado: await estadoVigilancia(f?.instalacion_id ?? null, titularId, perfilId) }
}
