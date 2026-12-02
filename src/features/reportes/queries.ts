import type { SupabaseClient } from '@supabase/supabase-js'
import { ROLES } from '@/lib/constants'
import type { Database } from '@/lib/supabase/database.types'
import { leerTodo } from '@/lib/supabase/leer-todo'
import type { Views } from '@/lib/supabase/types'

export async function listUsuariosReporte(
  supabase: SupabaseClient<Database>,
): Promise<{ id: string; user_name: string }[]> {
  const { data, error } = await supabase
    .from('users_info')
    .select('id, user_name')
    .in('rol', [ROLES.ADMINISTRADOR, ROLES.TESORERO])
    .order('user_name', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los usuarios: ${error.message}`)
  return (data ?? []).flatMap((u) => (u.id && u.user_name ? [{ id: u.id, user_name: u.user_name }] : []))
}

export async function listPagosPorUsuario(
  supabase: SupabaseClient<Database>,
  f: { userId: string; inicio: string; fin: string },
): Promise<Views<'reporte_pagos_detalle'>[]> {
  try {
    return await leerTodo((a, b) =>
      supabase
        .from('reporte_pagos_detalle')
        .select('*')
        .eq('user_id', f.userId)
        .gte('fecha_pago', f.inicio)
        .lte('fecha_pago', f.fin)
        .order('id', { ascending: false })
        .range(a, b),
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los pagos: ${(e as Error).message}`)
  }
}

export async function listPagosEnLinea(
  supabase: SupabaseClient<Database>,
  f: { inicio: string; fin: string },
): Promise<Views<'reporte_pagos_en_linea'>[]> {
  try {
    return await leerTodo((a, b) =>
      supabase
        .from('reporte_pagos_en_linea')
        .select('*')
        .gte('fecha_pago', f.inicio)
        .lte('fecha_pago', f.fin)
        .order('fecha_pago', { ascending: false })
        .order('intento_id', { ascending: false })
        .order('pago_id', { ascending: true })
        .range(a, b),
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los pagos en línea: ${(e as Error).message}`)
  }
}
