import 'server-only'
import Stripe from 'stripe'

let cliente: Stripe | null = null

/** Cliente de Stripe de la plataforma. La llave se lee al llamar; nunca va al navegador ni a la app. */
export function clienteStripe(): Stripe {
  const llave = process.env.STRIPE_SECRET_KEY?.trim()
  if (!llave) throw new Error('Falta la variable de entorno STRIPE_SECRET_KEY. Defínela en .env.local.')
  if (!cliente) cliente = new Stripe(llave)
  return cliente
}
