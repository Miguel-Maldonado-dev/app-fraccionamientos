import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import { parseRouteId } from '@/lib/route-id'
import { createAdminClient } from '@/lib/supabase/admin'
import { clienteStripe } from '@/lib/stripe/cliente'
import { crearSesionPago, MSG_NO_ENCONTRADO, type SesionesStripe } from '@/features/pagos-en-linea/servicio'

type Ctx = { params: Promise<{ id: string }> }

/** Crea (o reutiliza) la sesión de Stripe Checkout para pagar cuotas: `{ cuota_ids }` → `{ url, expira }`. */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const domicilioId = parseRouteId((await params).id)
  if (domicilioId === null) return jsonError(404, MSG_NO_ENCONTRADO)
  const sesiones = () => clienteStripe().checkout.sessions as unknown as SesionesStripe
  return crearSesionPago(auth.supabase, createAdminClient(), sesiones, auth.userId, domicilioId, request)
}
