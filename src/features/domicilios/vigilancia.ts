import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'

/** Límite de "Ver teléfono" por guardia (spec 2026-11-30 §4.2). */
export const LIMITE_TELEFONOS_POR_HORA = 30

export type DomicilioVigilancia = {
  domicilioId: number
  direccion: string
  residentePrincipal: string | null
  telefonoMascara: string | null
  tieneTelefono: boolean
  accesoActivo: boolean
}

/** Vista restringida de domicilios para vigilancia (RPC `domicilios_vigilancia`, con la sesión). */
export async function listDomiciliosVigilancia(
  supabase: SupabaseClient<Database>,
  busqueda?: string | null,
): Promise<DomicilioVigilancia[]> {
  const { data, error } = await supabase.rpc('domicilios_vigilancia', { p_busqueda: busqueda?.trim() || undefined })
  if (error) throw new Error(error.message)
  return (data ?? []).map((r) => ({
    domicilioId: r.domicilio_id,
    direccion: r.direccion,
    residentePrincipal: r.residente_principal,
    telefonoMascara: r.telefono_mascara,
    tieneTelefono: r.tiene_telefono,
    accesoActivo: r.acceso_activo,
  }))
}
