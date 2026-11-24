import type { NextRequest } from 'next/server'
import { AuthorizationError, requireCobranza } from '@/lib/auth/require-role'
import { parseRouteId } from '@/lib/route-id'
import { createClient } from '@/lib/supabase/server'
import { getReciboExtraPlataforma } from '@/features/cobranza/queries'
import { ticketExtraPlataforma } from '@/features/cobranza/recibo'
import { respuestaTicketPdf } from '@/features/pagos/recibo/respuesta'

/** Recibo (PDF) de un pago extra de la cobranza de la plataforma: solo super admin y cobranza. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ pagoId: string }> }) {
  try {
    await requireCobranza()
  } catch (e) {
    if (e instanceof AuthorizationError) {
      return e.code === 'NO_SESSION' ? new Response('No autorizado', { status: 401 }) : new Response('Recibo no disponible', { status: 404 })
    }
    throw e
  }

  const pagoId = parseRouteId((await params).pagoId)
  if (pagoId === null) return new Response('Recibo no disponible', { status: 404 })

  const recibo = await getReciboExtraPlataforma(await createClient(), pagoId)
  if (!recibo) return new Response('Recibo no disponible', { status: 404 })

  return respuestaTicketPdf(recibo.folio, ticketExtraPlataforma(recibo))
}
