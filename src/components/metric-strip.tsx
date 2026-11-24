import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { METRIC_TONE_CLASSES, type MetricTone } from '@/components/metric-card'

type StripItem = { label: string; value: string; icon: LucideIcon; tone?: MetricTone }

export function MetricStrip({ featured, items }: { featured: StripItem; items: StripItem[] }) {
  const FeaturedIcon = featured.icon
  return (
    <Card className="flex flex-col gap-0 divide-y divide-border py-0 lg:flex-row lg:divide-x lg:divide-y-0">
      <div className="flex items-center gap-3 px-4 py-3 sm:gap-4 sm:p-6 lg:flex-1">
        <div
          className={`flex size-10 shrink-0 items-center justify-center rounded-full sm:size-14 ${METRIC_TONE_CLASSES[featured.tone ?? 'primary']}`}
        >
          <FeaturedIcon className="size-5 sm:size-6" strokeWidth={1.75} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-secondary-foreground">{featured.label}</p>
          <p className="font-heading text-2xl leading-8 font-semibold text-brand-navy tabular-nums sm:text-[32px] sm:leading-10">{featured.value}</p>
        </div>
      </div>
      {items.map(({ label, value, icon: Icon, tone = 'neutral' }) => (
        <div key={label} className="flex items-center gap-3 px-4 py-3 sm:p-6 lg:flex-1">
          <div
            className={`flex size-9 shrink-0 items-center justify-center rounded-full [&>svg]:size-[18px] sm:size-10 sm:[&>svg]:size-5 ${METRIC_TONE_CLASSES[tone]}`}
          >
            <Icon strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-secondary-foreground">{label}</p>
            <p className="font-heading text-lg font-semibold text-brand-navy tabular-nums">{value}</p>
          </div>
        </div>
      ))}
    </Card>
  )
}
