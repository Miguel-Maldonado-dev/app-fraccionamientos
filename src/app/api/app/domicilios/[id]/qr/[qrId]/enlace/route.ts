import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import { parseRouteId } from '@/lib/route-id'
import { createAdminClient } from '@/lib/supabase/admin'
import { UUID } from '@/features/qr/enlaces'
import { enlacePase } from '@/features/qr/servicio'

/** Devuelve `{ url }`, el enlace público corto del pase (se reutiliza si ya existe). */
export async function POST(request: Request, { params }: { params: Promise<{ id: string; qrId: string }> }) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const { id, qrId } = await params
  const domicilioId = parseRouteId(id)
  if (domicilioId === null) return jsonError(404, 'Domicilio no encontrado')
  if (!UUID.test(qrId)) return jsonError(404, 'Pase no encontrado')
  return enlacePase(auth.supabase, createAdminClient(), domicilioId, qrId, request)
}
