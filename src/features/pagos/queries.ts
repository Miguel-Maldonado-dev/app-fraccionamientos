import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { TIPO_PAGO } from '@/lib/constants'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { Tables, Views } from '@/lib/supabase/types'
import { argsPagos, type FiltrosPagos } from './filtros'

export async function getPagoRecibo(
  supabase: SupabaseClient<Database>,
  pagoId: number,
): Promise<{ referencia: string; recibo: unknown } | null> {
  const { data, error } = await supabase
    .from('pagos')
    .select('referencia, recibo')
    .eq('id', pagoId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el recibo: ${error.message}`)
  return data
}

export async function getPagoIdPorCuota(
  supabase: SupabaseClient<Database>,
  cuotaId: number,
): Promise<number | null> {
  const { data, error } = await supabase
    .from('pagos')
    .select('id')
    .eq('cuota_id', cuotaId)
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el pago: ${error.message}`)
  return data?.id ?? null
}

export async function listMetodosPago(supabase: SupabaseClient<Database>): Promise<Tables<'metodos_pago'>[]> {
  const { data, error } = await supabase.from('metodos_pago').select('*').order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los métodos de pago: ${error.message}`)
  return data ?? []
}

export type PagoInfo = Views<'pagos_info'>

/** Una página de pagos con los filtros aplicados en SQL (`buscar_pagos`), del más reciente al más antiguo. */
export async function paginarPagos(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosPagos,
  pagina: number,
): Promise<Pagina<PagoInfo>> {
  try {
    return await paginar(
      (a, b) =>
        supabase.rpc('buscar_pagos', argsPagos(filtros), { count: 'exact' }).order('id', { ascending: false }).range(a, b),
      pagina,
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los pagos: ${(e as Error).message}`)
  }
}

export type ResumenPagos = { total: number; importe: number; extras: number }

/** Número de pagos, importe y pagos extra con los filtros, calculados en SQL. */
export async function resumenPagos(supabase: SupabaseClient<Database>, filtros: FiltrosPagos): Promise<ResumenPagos> {
  const { data, error } = await supabase.rpc('resumen_pagos', argsPagos(filtros)).single()
  if (error) throw new Error(`No se pudo calcular el resumen de pagos: ${error.message}`)
  return { total: Number(data?.total ?? 0), importe: Number(data?.importe ?? 0), extras: Number(data?.extras ?? 0) }
}

/** Años y conceptos con pagos (opciones de los filtros). */
export async function opcionesPagos(
  supabase: SupabaseClient<Database>,
): Promise<{ anios: number[]; conceptos: string[] }> {
  const { data, error } = await supabase.rpc('opciones_pagos').single()
  if (error) throw new Error(`No se pudieron leer las opciones de pagos: ${error.message}`)
  return { anios: (data?.anios ?? []).map(Number), conceptos: data?.conceptos ?? [] }
}

export async function listPagosExtraDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<PagoInfo[]> {
  const { data, error } = await supabase
    .from('pagos_info')
    .select('*')
    .eq('domicilio_id', domicilioId)
    .eq('tipo_pago_id', TIPO_PAGO.EXTRA)
    .order('id', { ascending: false })
  if (error) throw new Error(`No se pudieron leer los pagos extra: ${error.message}`)
  return data ?? []
}

export async function listConceptosExtra(supabase: SupabaseClient<Database>): Promise<Tables<'conceptos_pago'>[]> {
  const { data, error } = await supabase
    .from('conceptos_pago')
    .select('*')
    .eq('tipo_pago_id', TIPO_PAGO.EXTRA)
    .order('id', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los conceptos extra: ${error.message}`)
  return data ?? []
}

export async function getConceptoPago(
  supabase: SupabaseClient<Database>,
  id: number,
): Promise<Tables<'conceptos_pago'> | null> {
  const { data, error } = await supabase.from('conceptos_pago').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`No se pudo leer el concepto: ${error.message}`)
  return data
}
