import type { Metadata } from 'next'
import { TarjetaStripe } from '@/features/pagos-en-linea/components/invitacion-stripe'
import { avisoOAuth, MSG_OAUTH_INVALIDO } from '@/features/pagos-en-linea/mensajes-oauth'

export const metadata: Metadata = { title: 'Conexión con Stripe — WEADMI', robots: { index: false, follow: false } }

/** Pantalla pública a la que regresa la invitación de OAuth. */
export default async function ResultadoStripePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const sp = await searchParams
  const aviso = avisoOAuth(sp)
  return (
    <TarjetaStripe titulo={aviso?.ok ? 'Cuenta conectada' : 'No se conectó la cuenta'}>
      <p className="mt-2 text-sm text-slate-600">{aviso?.mensaje ?? 'No hay un resultado que mostrar.'}</p>
      {aviso && !aviso.ok && aviso.mensaje === MSG_OAUTH_INVALIDO && (
        <p className="mt-2 text-sm text-slate-600">Si el problema continúa, pide un enlace nuevo a la administración de WEADMI.</p>
      )}
      <p className="mt-4 text-sm text-slate-600">Ya puedes cerrar esta página.</p>
    </TarjetaStripe>
  )
}
