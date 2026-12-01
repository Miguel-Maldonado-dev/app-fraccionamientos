import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import { parseRouteId } from '@/lib/route-id'
import { createAdminClient } from '@/lib/supabase/admin'
import { crearPase, listarPases } from '@/features/qr/servicio'

const MSG_NO_ENCONTRADO = 'Domicilio no encontrado'

type Ctx = { params: Promise<{ id: string }> }

/** Estado del QR del domicilio y sus pases (se listan aunque el medio esté deshabilitado). */
export async function GET(request: Request, { params }: Ctx) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const domicilioId = parseRouteId((await params).id)
  if (domicilioId === null) return jsonError(404, MSG_NO_ENCONTRADO)
  return listarPases(auth.supabase, createAdminClient(), domicilioId)
}

/** Crea un pase QR; exige `X-Idempotency-Key` (uuid por intento de envío). */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const domicilioId = parseRouteId((await params).id)
  if (domicilioId === null) return jsonError(404, MSG_NO_ENCONTRADO)
  return crearPase(auth.supabase, createAdminClient(), domicilioId, request)
}
