'use client'

import { useEffect } from 'react'

/**
 * Pantalla pública a la que vuelve Stripe Checkout; el pago lo confirma el webhook, no esta página.
 * Con `destino` (la dirección de la app que pagó) redirige sola: la app abrió el pago con una sesión
 * de regreso a esa dirección, así que el navegador se cierra y la app confirma. Sin `destino` (enlace
 * copiado y pagado desde otro teléfono) solo informa.
 */
export function RetornoPago({ titulo, mensaje, destino }: { titulo: string; mensaje: string; destino: string | null }) {
  useEffect(() => {
    if (destino) window.location.replace(destino)
  }, [destino])
  return (
    <main className="flex min-h-screen items-center justify-center p-4" style={{ backgroundColor: '#EEF2F7', colorScheme: 'light' }}>
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">{titulo}</h1>
        <p className="mt-2 text-sm text-slate-600">{mensaje}</p>
        {destino ? (
          <a
            href={destino}
            className="mt-6 inline-block w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-medium text-white"
          >
            Volver a WEADMI
          </a>
        ) : (
          <p className="mt-4 text-sm text-slate-600">Ya puedes cerrar esta página.</p>
        )}
      </div>
    </main>
  )
}
