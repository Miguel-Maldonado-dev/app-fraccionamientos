import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { EstadoTareaAbierta } from './filtros'
import type { Entidad, EstadoSync, Tarea } from './tipos'

/** Estado de la última tarea de una entidad; `tareaId` sirve para reintentarla. */
export type EstadoEntidad = { estado: EstadoSync; error: string | null; tareaId: string }

type FilaEstado = { id: string | null; entidad_id: number | null; estado: string | null; ultimo_error: string | null }

const base = (supabase: SupabaseClient<Database>) => supabase.from('sincronizaciones_acceso')

/**
 * Modo consola (superadmin): las tareas `asignar` reflejan el estado de pago del domicilio, que la
 * consola no debe revelar. Se excluyen del estado del domicilio y se oculta su `ultimo_error`.
 */
export type OpcionesConsulta = { consola?: boolean }

const aEstado = (f: FilaEstado): EstadoEntidad => ({
  estado: f.estado as EstadoSync,
  error: f.ultimo_error,
  tareaId: f.id ?? '',
})

/** Última tarea por `entidad_id` (vista `sincronizaciones_ultimas`: una fila por entidad). */
export async function estadoDeEntidades(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number | null,
  entidad: Entidad,
  ids: number[],
): Promise<Map<number, EstadoEntidad>> {
  const mapa = new Map<number, EstadoEntidad>()
  if (ids.length === 0) return mapa
  let q = supabase
    .from('sincronizaciones_ultimas')
    .select('id, entidad_id, estado, ultimo_error')
    .eq('entidad', entidad)
    .in('entidad_id', ids)
  if (fraccionamientoId != null) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await q
  if (error) throw new Error(error.message)
  for (const f of (data ?? []) as FilaEstado[]) {
    if (f.entidad_id != null && !mapa.has(f.entidad_id)) mapa.set(f.entidad_id, aEstado(f))
  }
  return mapa
}

/** Última tarea (de cualquier operación) de la entidad `domicilio`. */
export async function estadoDomicilio(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number | null,
  domicilioId: number,
  opciones: OpcionesConsulta = {},
): Promise<EstadoEntidad | null> {
  let q = base(supabase).select('id, entidad_id, estado, ultimo_error').eq('domicilio_id', domicilioId).eq('entidad', 'domicilio')
  if (fraccionamientoId != null) q = q.eq('fraccionamiento_id', fraccionamientoId)
  if (opciones.consola) q = q.neq('operacion', 'asignar')
  const { data, error } = await q.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(1)
  if (error) throw new Error(error.message)
  return data?.[0] ? aEstado(data[0] as FilaEstado) : null
}

export type TareaAbierta = Tarea & { direccion: string | null }

/**
 * Tareas no `ok` con la dirección del domicilio, paginadas (vista `sincronizaciones_abiertas`, que
 * hace el JOIN con domicilios en SQL), de la más antigua a la más reciente.
 */
export async function listTareasAbiertas(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number | null,
  opciones: OpcionesConsulta & { estado?: EstadoTareaAbierta | null; pagina?: number } = {},
): Promise<Pagina<TareaAbierta>> {
  const r = await paginar(
    (desde, hasta) => {
      let q = supabase.from('sincronizaciones_abiertas').select('*', { count: 'exact' })
      if (fraccionamientoId != null) q = q.eq('fraccionamiento_id', fraccionamientoId)
      if (opciones.estado) q = q.eq('estado', opciones.estado)
      return q.order('created_at', { ascending: true }).order('id', { ascending: true }).range(desde, hasta)
    },
    opciones.pagina ?? 1,
  )
  const filas = (r.filas as TareaAbierta[]).map((t) =>
    opciones.consola && t.operacion === 'asignar' ? { ...t, ultimo_error: null } : t,
  )
  return { ...r, filas }
}

export async function resumenSincronizacion(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number | null,
): Promise<{ pendientes: number; errores: number; ultimaOk: string | null }> {
  const contar = async (estado: EstadoSync) => {
    let q = base(supabase).select('id', { count: 'exact', head: true }).eq('estado', estado)
    if (fraccionamientoId != null) q = q.eq('fraccionamiento_id', fraccionamientoId)
    const { count, error } = await q
    if (error) throw new Error(error.message)
    return count ?? 0
  }
  const pendientes = contar('pendiente')
  const errores = contar('error')
  let ultima = base(supabase).select('updated_at').eq('estado', 'ok')
  if (fraccionamientoId != null) ultima = ultima.eq('fraccionamiento_id', fraccionamientoId)
  const [nPendientes, nErrores, { data, error }] = await Promise.all([
    pendientes,
    errores,
    ultima.order('updated_at', { ascending: false }).limit(1),
  ])
  if (error) throw new Error(error.message)
  return { pendientes: nPendientes, errores: nErrores, ultimaOk: data?.[0]?.updated_at ?? null }
}
