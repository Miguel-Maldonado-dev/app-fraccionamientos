import { after } from 'next/server'

/** Registro del pago y, tras responder, recálculo de permisos y reintentos de la comisión real (~10 s). */
export const maxDuration = 60
import type { PaymentIntentsStripe } from '@/features/pagos-en-linea/registro'
import { manejarWebhook, type EventoStripe } from '@/features/pagos-en-linea/webhook'
import { clienteStripe } from '@/lib/stripe/cliente'
import { createAdminClient } from '@/lib/supabase/admin'

/** Webhook de Stripe (eventos de cuentas conectadas). Público: lo autentica la firma. */
export async function POST(request: Request) {
  return manejarWebhook(request, {
    verificar: (cuerpo, firma, secreto) =>
      clienteStripe().webhooks.constructEvent(cuerpo, firma, secreto) as unknown as EventoStripe,
    admin: createAdminClient,
    pagos: () => clienteStripe().paymentIntents as unknown as PaymentIntentsStripe,
    despues: (tarea) => after(tarea),
    secreto: process.env.STRIPE_WEBHOOK_SECRET,
  })
}
