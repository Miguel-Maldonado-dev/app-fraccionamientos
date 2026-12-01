import type { Metadata } from 'next'
import { RetornoPago } from '@/features/pagos-en-linea/components/retorno-pago'
import { retornoValido } from '@/features/pagos-en-linea/retorno'

export const metadata: Metadata = { title: 'Pago recibido — WEADMI', robots: { index: false, follow: false } }

export default async function PagoExitoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { app } = await searchParams
  return <RetornoPago titulo="Pago recibido" mensaje="Estamos confirmando tu pago; en unos momentos lo verás en la app." destino={retornoValido(Array.isArray(app) ? app[0] : app)} />
}
