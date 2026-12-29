import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { TAMANO_PAGINA, type Pagina } from '@/lib/supabase/paginar'

/** Límite de "Ver teléfono" por guardia (spec 2026-11-30 §4.2). */
export const LIMITE_TELEFONOS_POR_HORA = 30

export type DomicilioVigilancia = {
  domicilioId: number
  direccion: string
  residentePrincipal: string | null
  telefonoMascara: string | null
  tieneTelefono: boolean
  accesoActivo: boolean
  /** Cuenta de servicio (basura, gas, personal): aparece al buscar un acceso, con la etiqueta "Servicio". */
  esServicio: boolean
}

type FilaRpc = Database['public']['Functions']['domicilios_vigilancia']['Returns'][number]

const aDomicilio = (r: FilaRpc): DomicilioVigilancia => ({
  domicilioId: r.domicilio_id,
  direccion: r.direccion,
  residentePrincipal: r.residente_principal,
  telefonoMascara: r.telefono_mascara,
  tieneTelefono: r.tiene_telefono,
  accesoActivo: r.acceso_activo,
  esServicio: r.es_servicio,
})

async function leerPagina(supabase: SupabaseClient<Database>, busqueda: string | null | undefined, desde: number, limite: number) {
  const { data, error } = await supabase.rpc('domicilios_vigilancia', {
    p_busqueda: busqueda?.trim() || undefined,
    p_desde: desde,
    p_limite: limite,
  })
  if (error) throw new Error(error.message)
  return data ?? []
}

/**
 * Vista restringida de domicilios para vigilancia (RPC `domicilios_vigilancia`, con la sesión), paginada
 * en SQL con orden natural por dirección. Una página fuera de rango se ajusta a la última.
 */
export async function listDomiciliosVigilancia(
  supabase: SupabaseClient<Database>,
  busqueda: string | null | undefined,
  pagina: number = 1,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<DomicilioVigilancia>> {
  let actual = Math.max(1, Math.floor(pagina) || 1)
  let filas = await leerPagina(supabase, busqueda, (actual - 1) * tamano, tamano)
  if (filas.length === 0 && actual > 1) {
    // Fuera de rango: el total viene en las filas, así que se pide la primera para conocerlo.
    const total = Number((await leerPagina(supabase, busqueda, 0, 1))[0]?.total ?? 0)
    actual = Math.max(1, Math.ceil(total / tamano))
    filas = await leerPagina(supabase, busqueda, (actual - 1) * tamano, tamano)
  }
  const total = Number(filas[0]?.total ?? 0)
  return { filas: filas.map(aDomicilio), total, pagina: actual, paginas: Math.max(1, Math.ceil(total / tamano)) }
}

/** Búsqueda para el diálogo de apertura: como máximo `LIMITE_BUSQUEDA_APERTURA` domicilios. */
export const LIMITE_BUSQUEDA_APERTURA = 50

export async function buscarDomiciliosVigilancia(
  supabase: SupabaseClient<Database>,
  busqueda: string | null | undefined,
): Promise<DomicilioVigilancia[]> {
  return (await leerPagina(supabase, busqueda, 0, LIMITE_BUSQUEDA_APERTURA)).map(aDomicilio)
}
