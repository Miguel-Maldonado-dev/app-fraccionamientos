import type { Metadata } from 'next'
import { RetornoPago } from '@/features/pagos-en-linea/components/retorno-pago'
import { retornoValido } from '@/features/pagos-en-linea/retorno'

export const metadata: Metadata = { title: 'Pago cancelado — WEADMI', robots: { index: false, follow: false } }

export default async function PagoCanceladoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { app } = await searchParams
  return <RetornoPago titulo="Pago cancelado" mensaje="No se hizo ningún cargo." destino={retornoValido(Array.isArray(app) ? app[0] : app)} />
}
