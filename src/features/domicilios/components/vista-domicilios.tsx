'use client'

import { Home, Truck, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { VistaDomicilios } from './domicilios-filters'

const OPCIONES: { value: VistaDomicilios; label: string; icon: LucideIcon }[] = [
  { value: 'domicilios', label: 'Domicilios', icon: Home },
  { value: 'servicio', label: 'Cuentas de servicio', icon: Truck },
]

/** Selector de dos posiciones entre los domicilios y las cuentas de servicio, con su conteo. */
export function VistaDomiciliosSelector({
  vista,
  conteos,
  onChange,
}: {
  vista: VistaDomicilios
  conteos?: Record<VistaDomicilios, number>
  onChange: (v: VistaDomicilios) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Vista"
      className="inline-flex w-full rounded-xl border border-border bg-muted p-1 sm:w-auto"
    >
      {OPCIONES.map(({ value, label, icon: Icon }) => {
        const activa = vista === value
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={activa}
            onClick={() => !activa && onChange(value)}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors sm:flex-none',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
              activa ? 'bg-card text-foreground shadow-sm' : 'text-secondary-foreground hover:text-foreground',
            )}
          >
            <Icon className={cn('size-4', activa ? 'text-primary' : '')} aria-hidden />
            {label}
            {conteos && (
              <span
                className={cn(
                  'min-w-6 rounded-full px-1.5 py-0.5 text-xs tabular-nums',
                  activa ? 'bg-primary-light text-primary' : 'bg-card text-secondary-foreground',
                )}
              >
                {conteos[value]}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
