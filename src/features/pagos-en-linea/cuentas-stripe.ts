import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { clienteStripe } from '@/lib/stripe/cliente'
import type { Database } from '@/lib/supabase/types'

type Cliente = SupabaseClient<Database>

/** Base pública: `PUBLIC_SITE_URL`; fuera de producción, el origen de la petición (como `urlEnlace`). */
export function basePublica(origen: string | null): string {
  const configurada = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, '')
  if (!configurada && process.env.NODE_ENV === 'production') throw new Error('Falta PUBLIC_SITE_URL')
  if (configurada) return configurada
  if (!origen) throw new Error('No se pudo determinar la URL pública')
  return origen.replace(/\/+$/, '')
}

export const rutaRetornoStripe = (fraccionamientoId: number) => `/admin/fraccionamientos/${fraccionamientoId}?tab=cobro`

/** Consulta la cuenta en Stripe y guarda `charges_enabled`. Devuelve el valor o null si no hay cuenta. */
export async function sincronizarCuentaStripe(supabase: Cliente, fraccionamientoId: number): Promise<boolean | null> {
  const { data, error } = await supabase
    .from('stripe_cuentas')
    .select('cuenta_id, cobros_habilitados')
    .eq('fraccionamiento_id', fraccionamientoId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const cuenta = await clienteStripe().accounts.retrieve(data.cuenta_id)
  const habilitados = Boolean(cuenta.charges_enabled)
  if (habilitados !== data.cobros_habilitados) {
    const { error: e } = await supabase
      .from('stripe_cuentas')
      .update({ cobros_habilitados: habilitados })
      .eq('fraccionamiento_id', fraccionamientoId)
    if (e) throw new Error(e.message)
  }
  return habilitados
}
