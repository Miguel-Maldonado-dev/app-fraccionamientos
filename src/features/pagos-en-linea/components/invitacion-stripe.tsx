'use client'

import { useTransition } from 'react'
import { Button } from '@/components/ui/button'

/** Tarjeta pública de las páginas de invitación y de resultado (misma estética que el retorno de pago). */
export function TarjetaStripe({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-4" style={{ backgroundColor: '#EEF2F7', colorScheme: 'light' }}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">{titulo}</h1>
        {children}
      </div>
    </main>
  )
}

/** Botón "Conectar con Stripe" de la invitación; `conectar` es la acción pública que revalida el token y redirige. */
export function ConectarConStripe({ nombre, conectar }: { nombre: string; conectar: () => Promise<void> }) {
  const [pendiente, iniciar] = useTransition()
  return (
    <>
      <p className="mt-2 text-sm text-slate-600">
        Autoriza a WEADMI a cobrar con tu cuenta de Stripe los pagos en línea de <strong>{nombre}</strong>.
      </p>
      <Button className="mt-6 w-full" disabled={pendiente} onClick={() => iniciar(() => conectar())}>
        {pendiente ? 'Redirigiendo a Stripe…' : 'Conectar con Stripe'}
      </Button>
    </>
  )
}
