import { MetricCard, type MetricCardProps, type MetricDensity } from '@/components/metric-card'

const MOVIL = [
  'max-sm:gap-0 max-sm:overflow-hidden max-sm:rounded-xl max-sm:border max-sm:border-border max-sm:bg-card',
  'max-sm:[&>[data-slot=card]+[data-slot=card]]:border-t max-sm:[&>[data-slot=card]+[data-slot=card]]:border-border',
  'max-sm:[&>[data-slot=card]]:rounded-none max-sm:[&>[data-slot=card]]:border-x-0 max-sm:[&>[data-slot=card]]:border-b-0 max-sm:[&>[data-slot=card]:first-child]:border-t-0 max-sm:[&>[data-slot=card]]:shadow-none',
  'max-sm:[&>[data-slot=card]]:bg-transparent max-sm:[&>[data-slot=card]]:px-4 max-sm:[&>[data-slot=card]]:py-3',
  'max-sm:[&>[data-slot=card]]:gap-3',
  'max-sm:[&_[data-slot=metric-body]]:flex max-sm:[&_[data-slot=metric-body]]:w-full max-sm:[&_[data-slot=metric-body]]:flex-row max-sm:[&_[data-slot=metric-body]]:items-center max-sm:[&_[data-slot=metric-body]]:gap-3',
  'max-sm:[&_[data-slot=metric-icon]]:size-9 max-sm:[&_[data-slot=metric-icon]_svg]:size-[18px]',
  'max-sm:[&_[data-slot=metric-value]]:text-lg max-sm:[&_[data-slot=metric-value]]:leading-6',
  'max-sm:[&_[data-slot=metric-helper]]:hidden',
].join(' ')

const COLUMNS = { 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4' } as const

export function MetricGroup({
  items,
  columns = 3,
  density = 'default',
}: {
  items: MetricCardProps[]
  columns?: 3 | 4
  density?: MetricDensity
}) {
  return (
    // Celular: un solo "resumen" (una tarjeta con filas divididas) en vez de tarjetas grandes apiladas.
    <div data-slot="metric-group" className={`${MOVIL} grid grid-cols-1 gap-4 sm:grid-cols-2 ${COLUMNS[columns]}`}>
      {items.map((item) => (
        <MetricCard key={item.label} density={density} {...item} />
      ))}
    </div>
  )
}
