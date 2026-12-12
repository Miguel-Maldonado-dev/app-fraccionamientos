import type { Metadata } from 'next'
import { connection } from 'next/server'
import { ConectarConStripe, TarjetaStripe } from '@/features/pagos-en-linea/components/invitacion-stripe'
import { MSG_INVITACION_INVALIDA, MSG_YA_CONECTADO } from '@/features/pagos-en-linea/cuentas'
import { validarInvitacion } from '@/features/pagos-en-linea/invitacion'
import { conectarDesdeInvitacion } from '@/features/pagos-en-linea/invitacion-actions'

export const metadata: Metadata = { title: 'Conectar Stripe — WEADMI', robots: { index: false, follow: false } }

/** Invitación pública para que el dueño de una cuenta de Stripe la conecte a un fraccionamiento. */
export default async function InvitacionStripePage({ params }: { params: Promise<{ token: string }> }) {
  await connection()
  const { token } = await params
  const v = await validarInvitacion(token).catch(() => ({ estado: 'invalida' as const }))
  if (v.estado === 'invalida') {
    return (
      <TarjetaStripe titulo="Enlace no válido">
        <p className="mt-2 text-sm text-slate-600">{MSG_INVITACION_INVALIDA}</p>
      </TarjetaStripe>
    )
  }
  if (v.estado === 'ya_conectado') {
    return (
      <TarjetaStripe titulo="Ya está conectado">
        <p className="mt-2 text-sm text-slate-600">{MSG_YA_CONECTADO}</p>
      </TarjetaStripe>
    )
  }
  return (
    <TarjetaStripe titulo="Conectar tu cuenta de Stripe">
      <ConectarConStripe nombre={v.nombre} conectar={conectarDesdeInvitacion.bind(null, token)} />
    </TarjetaStripe>
  )
}
