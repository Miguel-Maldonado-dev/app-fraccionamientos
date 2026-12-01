import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import { parseRouteId } from '@/lib/route-id'
import { createAdminClient } from '@/lib/supabase/admin'
import { revocarPase } from '@/features/qr/servicio'

const ID_QR = /^[A-Za-z0-9_-]{1,64}$/

/** Revoca un pase QR del titular del domicilio (404 en access-core ⇒ ya revocado ⇒ 204). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string; qrId: string }> }) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)
  const { id, qrId } = await params
  const domicilioId = parseRouteId(id)
  if (domicilioId === null) return jsonError(404, 'Domicilio no encontrado')
  if (!ID_QR.test(qrId)) return jsonError(404, 'Pase no encontrado')
  return revocarPase(auth.supabase, createAdminClient(), domicilioId, qrId)
}
