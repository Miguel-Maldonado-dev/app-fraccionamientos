import { AlertTriangle } from 'lucide-react'
import type { PagoPorRevisar } from '../cuentas'

const fmtMx = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const fmtFecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' })

/** Aviso de pagos en línea cobrados que no se pudieron registrar solos (estado `revisar`). */
export function PagosPorRevisar({ rows }: { rows: PagoPorRevisar[] }) {
  if (rows.length === 0) return null
  return (
    <section
      role="alert"
      className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100"
    >
      <h2 className="flex items-center gap-2 text-sm font-semibold">
        <AlertTriangle className="size-4" /> Pagos en línea por revisar
      </h2>
      <p className="text-xs">Se cobraron en Stripe pero no se registraron. Revísalos y, si procede, haz la devolución en Stripe.</p>
      <ul className="space-y-2">
        {rows.map((p) => (
          <li key={p.id} className="rounded-md bg-background/60 p-2 text-xs">
            <div className="flex flex-wrap gap-x-3 font-medium">
              <span>{fmtFecha.format(new Date(p.createdAt))}</span>
              <span>{fmtMx.format(p.total)}</span>
              <span className="font-mono">{p.paymentIntentId ?? 'Sin referencia'}</span>
            </div>
            {p.detalle && <p className="mt-1 whitespace-pre-line">{p.detalle}</p>}
          </li>
        ))}
      </ul>
    </section>
  )
}
