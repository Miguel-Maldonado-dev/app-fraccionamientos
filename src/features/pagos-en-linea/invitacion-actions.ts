'use server'

import { redirect } from 'next/navigation'
import { validarInvitacion } from './invitacion'
import { iniciarOAuth } from './oauth'

/** Pública (sin sesión): revalida el token y manda al dueño de la cuenta a la autorización de Stripe. */
export async function conectarDesdeInvitacion(token: string): Promise<void> {
  const v =
    typeof token === 'string' && token.length > 0 && token.length <= 200
      ? await validarInvitacion(token).catch((e) => {
          console.error('[stripe-oauth] invitación', e instanceof Error ? e.message : 'desconocido')
          return null
        })
      : null
  if (!v || v.estado === 'invalida') redirect('/stripe/conectar/resultado?stripe=oauth&ok=0&msg=invalido')
  if (v.estado === 'ya_conectado') redirect('/stripe/conectar/resultado?stripe=oauth&ok=0&msg=ya_conectado')
  const url = await iniciarOAuth(v.fraccionamientoId, 'invitacion', v.invitacionId)
  redirect(url)
}
