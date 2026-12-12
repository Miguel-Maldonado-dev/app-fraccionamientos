import { revalidatePath } from 'next/cache'
import { NextResponse, type NextRequest } from 'next/server'
import { basePublica } from '@/features/pagos-en-linea/cuentas-stripe'
import { COOKIE_NONCE } from '@/features/pagos-en-linea/oauth'
import { revocarAutorizacion } from '@/features/pagos-en-linea/revocacion'
import { destinoRedireccion, regresoSeguro, type ResultadoRegreso } from '@/features/pagos-en-linea/vinculacion'
import { clienteStripe } from '@/lib/stripe/cliente'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'

/** Regreso de la autorización OAuth de Stripe Connect (cuentas existentes). */
export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const resultado: ResultadoRegreso = await regresoSeguro(
    {
      code: q.get('code') ?? undefined,
      error: q.get('error') ?? undefined,
      state: q.get('state') ?? undefined,
      cookieNonce: request.cookies.get(COOKIE_NONCE)?.value,
    },
    {
      admin: createAdminClient,
      canjear: async (code) => {
        const r = await clienteStripe().oauth.token({ grant_type: 'authorization_code', code })
        if (!r.stripe_user_id) throw new Error('Stripe no devolvió stripe_user_id')
        return r.stripe_user_id
      },
      leerCuenta: async (id) => {
        const c = await clienteStripe().accounts.retrieve(id)
        return { country: c.country ?? null, default_currency: c.default_currency ?? null, charges_enabled: !!c.charges_enabled }
      },
      revocar: revocarAutorizacion,
    },
  )
  try {
    if (resultado.ok && resultado.fid !== null) {
      if (resultado.destino === 'consola') revalidatePath(`/admin/fraccionamientos/${resultado.fid}`)
      if (resultado.destino === 'admin') revalidatePath('/configuracion')
    }
  } catch (err) {
    // La cuenta ya quedó guardada; solo falló la revalidación.
    console.error('[stripe-oauth] revalidatePath', err instanceof Error ? err.message : 'desconocido')
  }
  let base: string
  try {
    base = basePublica(request.nextUrl.origin)
  } catch {
    base = request.nextUrl.origin
  }
  const respuesta = NextResponse.redirect(new URL(destinoRedireccion(resultado), base))
  respuesta.cookies.set(COOKIE_NONCE, '', { path: '/api/stripe/oauth', maxAge: 0 })
  return respuesta
}
