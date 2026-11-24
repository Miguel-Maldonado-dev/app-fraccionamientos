import 'server-only'
import type { ReciboDatos } from '@/features/pagos/recibo/datos'
import { cargarLogo } from '@/features/pagos/recibo/logo'
import { generarReciboPdf, generarTicketPdf, type Ticket } from '@/features/pagos/recibo/pdf'

/** PDF del recibo generado al vuelo a partir de la foto JSON guardada al registrar el pago. */
export async function respuestaReciboPdf(referencia: string, datos: ReciboDatos): Promise<Response> {
  return respuestaPdf(referencia, await generarReciboPdf(datos, referencia, await cargarLogo()))
}

/** PDF de un ticket genérico (p. ej. el recibo de la cobranza de la plataforma). */
export async function respuestaTicketPdf(referencia: string, ticket: Ticket): Promise<Response> {
  return respuestaPdf(referencia, await generarTicketPdf(ticket, referencia, await cargarLogo()))
}

function respuestaPdf(referencia: string, bytes: Uint8Array): Response {
  const filename = referencia.replace(/["\\\r\n]/g, '').replace(/[^\x20-\x7E]/g, '')
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${filename}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
