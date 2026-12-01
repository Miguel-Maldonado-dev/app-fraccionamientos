import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import type { PaymentIntentsStripe } from '@/features/pagos-en-linea/registro'
import { parseRouteId } from '@/lib/route-id'
import { createAdminClient } from '@/lib/supabase/admin'
import { after } from 'next/server'
import { clienteStripe } from '@/lib/stripe/cliente'
import { MSG_NO_ENCONTRADO, opcionesPago, type SesionesStripe } from '@/features/pagos-en-linea/servicio'

type Ctx = { params: Promise<{ id: string }> }

/** Opciones de pago en línea del domicilio: disponibilidad, comisión, tarifa y cuotas pagables. */
export async function GET(request: Request, { params }: Ctx) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const domicilioId = parseRouteId((await params).id)
  if (domicilioId === null) return jsonError(404, MSG_NO_ENCONTRADO)
  return opcionesPago(auth.supabase, createAdminClient(), domicilioId, {
    stripe: () => clienteStripe().checkout.sessions as unknown as SesionesStripe,
    pagos: () => clienteStripe().paymentIntents as unknown as PaymentIntentsStripe,
    despues: (tarea) => after(tarea),
  })
}
