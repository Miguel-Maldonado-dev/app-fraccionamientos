import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { leerTodo } from '@/lib/supabase/leer-todo'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { Tables, Views } from '@/lib/supabase/types'
import { argsMovimientos, type FiltrosMovimientos } from './filtros'

type Movimiento = Views<'movimientos_info'>

/** Una página de movimientos con los filtros aplicados en SQL (`buscar_movimientos`), del más reciente al más antiguo. */
export async function paginarMovimientos(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosMovimientos,
  pagina: number,
): Promise<Pagina<Movimiento>> {
  try {
    return await paginar(
      (a, b) =>
        supabase
          .rpc('buscar_movimientos', argsMovimientos(filtros), { count: 'exact' })
          .order('id', { ascending: false })
          .range(a, b),
      pagina,
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los movimientos: ${(e as Error).message}`)
  }
}

/** Todos los movimientos que cumplen los filtros (exportación), leídos en páginas de 1,000. */
export async function listMovimientosFiltrados(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosMovimientos,
): Promise<Movimiento[]> {
  try {
    return await leerTodo((a, b) =>
      supabase.rpc('buscar_movimientos', argsMovimientos(filtros)).order('id', { ascending: false }).range(a, b),
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los movimientos: ${(e as Error).message}`)
  }
}

export type ResumenMovimientos = { ingresos: number; egresos: number; total: number }

/** Ingresos, egresos y número de movimientos con los filtros, calculados en SQL. */
export async function resumenMovimientos(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosMovimientos,
): Promise<ResumenMovimientos> {
  const { data, error } = await supabase.rpc('resumen_movimientos', argsMovimientos(filtros)).single()
  if (error) throw new Error(`No se pudo calcular el resumen de movimientos: ${error.message}`)
  return { ingresos: Number(data?.ingresos ?? 0), egresos: Number(data?.egresos ?? 0), total: Number(data?.total ?? 0) }
}

/** Años con movimientos, del más reciente al más antiguo (opciones del filtro). */
export async function aniosMovimientos(supabase: SupabaseClient<Database>): Promise<number[]> {
  const { data, error } = await supabase.rpc('anios_movimientos')
  if (error) throw new Error(`No se pudieron leer los años de movimientos: ${error.message}`)
  return (data ?? []).map(Number)
}

/** Los últimos `limite` movimientos (Inicio). */
export async function listUltimosMovimientos(
  supabase: SupabaseClient<Database>,
  limite = 5,
): Promise<Movimiento[]> {
  const { data, error } = await supabase
    .from('movimientos_info')
    .select('*')
    .order('id', { ascending: false })
    .limit(limite)
  if (error) throw new Error(`No se pudieron leer los movimientos: ${error.message}`)
  return data ?? []
}

export async function listTiposMovimiento(
  supabase: SupabaseClient<Database>,
): Promise<Tables<'tipos_movimientos'>[]> {
  const { data, error } = await supabase.from('tipos_movimientos').select('*').order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los tipos de movimiento: ${error.message}`)
  return data ?? []
}
