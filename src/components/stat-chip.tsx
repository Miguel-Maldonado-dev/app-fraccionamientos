import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

const TONO = {
  neutral: { box: 'border border-border bg-card', icon: 'text-brand-primary' },
  success: { box: 'bg-success-light', icon: 'text-success-foreground' },
  info: { box: 'bg-muted', icon: 'text-muted-foreground' },
} as const

/** Indicador compacto para el encabezado de una tarjeta: ícono, valor y etiqueta. */
export function StatChip({
  icon: Icon,
  valor,
  etiqueta,
  tono = 'neutral',
}: {
  icon: LucideIcon
  valor: ReactNode
  etiqueta: string
  tono?: keyof typeof TONO
}) {
  const t = TONO[tono]
  return (
    <div data-slot="stat-chip" data-tono={tono} className={cn('flex min-w-0 items-center gap-1.5 rounded-xl px-2.5 py-2 sm:gap-3 sm:px-4', t.box)}>
      <Icon className={cn('size-5 shrink-0 sm:size-6', t.icon)} aria-hidden="true" />
      <div className="flex min-w-0 flex-col leading-tight">
        <span className="font-heading text-base font-semibold text-brand-navy sm:text-lg">{valor}</span>
        <span className="truncate text-[11px] text-muted-foreground sm:text-xs">{etiqueta}</span>
      </div>
    </div>
  )
}
