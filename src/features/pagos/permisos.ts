import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { instalacionDe, recalcularPermisos } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import type { Database } from '@/lib/supabase/types'

/**
 * Con la cuota pagada el domicilio puede dejar de ser moroso: se recalcula su permiso en access-core.
 * `fraccionamientoId` null usa el del usuario en sesión; el webhook pasa el del intento (cliente service-role).
 * Un fallo aquí no tumba el pago (ya está registrado): se deja en el log y el cron diario lo recalcula.
 */
export async function recalcularPermisosTrasPago(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number | null = null,
): Promise<void> {
  try {
    const inst = await instalacionDe(supabase, fraccionamientoId)
    if (!inst) return
    await recalcularPermisos(supabase, inst.fid)
    dispararSincronizacion(inst.fid)
  } catch (e) {
    console.error(`No se pudieron recalcular los permisos de acceso tras el pago: ${e instanceof Error ? e.message : e}`)
  }
}
