import type { Metadata } from 'next'
import { connection } from 'next/server'
import { AvisoPase, TarjetaPase } from '@/features/qr/components/pase-publico'
import { cargarPasePublico, MSG_FALLO, MSG_NO_DISPONIBLE } from '@/features/qr/publico'

export const metadata: Metadata = {
  title: 'Pase de visita — WEADMI',
  robots: { index: false, follow: false },
}

/** Página pública del pase QR: sin sesión, sin caché (cada visita consulta access-core). */
export default async function PasePublicoPage({ params }: { params: Promise<{ token: string }> }) {
  await connection()
  const { token } = await params
  const r = await cargarPasePublico(token)
  return (
    <main className="flex min-h-screen items-center justify-center p-4" style={{ backgroundColor: '#EEF2F7', colorScheme: 'light' }}>
      {r.tipo === 'ok' ? (
        <TarjetaPase pase={r.pase} />
      ) : (
        <AvisoPase mensaje={r.tipo === 'error' ? MSG_FALLO : MSG_NO_DISPONIBLE} />
      )}
    </main>
  )
}
