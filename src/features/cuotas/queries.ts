import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { Tables, Views } from '@/lib/supabase/types'

export type CuotaInfo = Views<'cuotas_info'>

// --- Cuotas por periodo (todas las viviendas), paginadas en el servidor ---

export type FiltrosCuotasPeriodo = { anio: number; mes: number; estatus: string | null; q: string }

const argsCuotas = (f: FiltrosCuotasPeriodo) => ({
  p_anio: f.anio,
  p_mes: f.mes,
  p_estatus: f.estatus ?? undefined,
  p_q: f.q || undefined,
})

export async function listCuotasPeriodo(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosCuotasPeriodo,
  pagina: number,
): Promise<Pagina<CuotaInfo>> {
  try {
    return await paginar(
      (a, b) =>
        supabase
          .rpc('buscar_cuotas_periodo', argsCuotas(filtros), { count: 'exact' })
          // `orden`: row_number por dirección natural (collation natural_es) e id, calculado en la RPC.
          .order('orden', { ascending: true })
          .range(a, b),
      pagina,
    )
  } catch (e) {
    throw new Error(`No se pudieron leer las cuotas: ${(e as Error).message}`)
  }
}

export type ResumenCuotasPeriodo = { total: number; importeTotal: number; pendientes: number }

/** Métricas del periodo con los mismos filtros de la lista (todas las páginas). */
export async function resumenCuotasPeriodo(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosCuotasPeriodo,
): Promise<ResumenCuotasPeriodo> {
  const { data, error } = await supabase.rpc('resumen_cuotas_periodo', argsCuotas(filtros))
  if (error) throw new Error(`No se pudo leer el resumen de cuotas: ${error.message}`)
  const r = data?.[0]
  return { total: Number(r?.total ?? 0), importeTotal: Number(r?.importe ?? 0), pendientes: Number(r?.pendientes ?? 0) }
}

// --- Catálogos ---

export async function listAnios(supabase: SupabaseClient<Database>): Promise<number[]> {
  const { data, error } = await supabase.from('anios').select('anio').order('anio', { ascending: false })
  if (error) throw new Error(`No se pudieron leer los años: ${error.message}`)
  return (data ?? []).map((r) => r.anio)
}

export async function listMeses(
  supabase: SupabaseClient<Database>,
): Promise<{ id: number; name: string }[]> {
  const { data, error } = await supabase.from('meses').select('id, name').order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los meses: ${error.message}`)
  return data ?? []
}

export async function listEstatus(supabase: SupabaseClient<Database>): Promise<string[]> {
  const { data, error } = await supabase.from('estatus').select('name').order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los estatus: ${error.message}`)
  return (data ?? []).map((r) => r.name)
}

// --- Cuotas de un domicilio ---

export async function listCuotasDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<CuotaInfo[]> {
  const { data, error } = await supabase
    .from('cuotas_info')
    .select('*')
    .eq('domicilio_id', domicilioId)
    .order('anio', { ascending: false })
    .order('mes', { ascending: false })
  if (error) throw new Error(`No se pudieron leer las cuotas: ${error.message}`)
  return data ?? []
}

export async function getCuotaInfo(supabase: SupabaseClient<Database>, id: number): Promise<CuotaInfo | null> {
  const { data, error } = await supabase.from('cuotas_info').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`No se pudo leer la cuota: ${error.message}`)
  return data
}

export async function getDescuentoCuota(
  supabase: SupabaseClient<Database>,
  cuotaId: number,
): Promise<Tables<'descuento_cuota'> | null> {
  const { data, error } = await supabase
    .from('descuento_cuota')
    .select('*')
    .eq('cuota_id', cuotaId)
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el descuento: ${error.message}`)
  return data
}

export async function getRecargoCuota(
  supabase: SupabaseClient<Database>,
  cuotaId: number,
): Promise<Tables<'recargo_cuota'> | null> {
  const { data, error } = await supabase
    .from('recargo_cuota')
    .select('*')
    .eq('cuota_id', cuotaId)
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el recargo: ${error.message}`)
  return data
}

export async function listConceptosDescuento(
  supabase: SupabaseClient<Database>,
  fraccionamientoId?: number,
): Promise<Tables<'conceptos_descuento'>[]> {
  let q = supabase.from('conceptos_descuento').select('*')
  if (fraccionamientoId !== undefined) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await q.order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los descuentos: ${error.message}`)
  return data ?? []
}

export async function listConceptosRecargo(
  supabase: SupabaseClient<Database>,
  fraccionamientoId?: number,
): Promise<Tables<'conceptos_recargo'>[]> {
  let q = supabase.from('conceptos_recargo').select('*')
  if (fraccionamientoId !== undefined) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await q.order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los recargos: ${error.message}`)
  return data ?? []
}
