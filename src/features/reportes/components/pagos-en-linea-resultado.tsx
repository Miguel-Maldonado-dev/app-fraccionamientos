import { AlertTriangle, CreditCard, Receipt, Wallet } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { MetricCard } from '@/components/metric-card'
import { Card } from '@/components/ui/card'
import { formatMoney } from '@/lib/format'
import type { Views } from '@/lib/supabase/types'
import { totalesEnLinea } from '../totals'
import { ExportarPagosEnLinea } from './exportar-pagos-en-linea'
import { PagosEnLineaTabla } from './pagos-en-linea-tabla'

type DatosExport = { fraccionamiento: string; inicio: string; fin: string }

export function PagosEnLineaResultado({
  rows,
  exportar,
}: {
  rows: Views<'reporte_pagos_en_linea'>[]
  exportar?: DatosExport
}) {
  if (rows.length === 0)
    return <EmptyState title="Sin pagos en línea" description="No hay pagos en línea en este periodo" icon={CreditCard} />
  const t = totalesEnLinea(rows)
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="grid w-full gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard label="Cobrado" value={formatMoney(t.cobrado)} helper="pagos registrados" icon={Receipt} tone="primary" density="compact" />
          <MetricCard label="Comisiones" value={formatMoney(t.comisiones)} helper="absorbidas por el fraccionamiento" icon={CreditCard} tone="danger" density="compact" />
          <MetricCard label="Neto" value={formatMoney(t.neto)} helper="cobrado menos comisiones" icon={Wallet} tone="success" density="compact" />
          <MetricCard
            label="Por revisar"
            value={formatMoney(t.revisar.importe)}
            helper={`${t.revisar.cantidad} ${t.revisar.cantidad === 1 ? 'intento' : 'intentos'}, fuera del total`}
            icon={AlertTriangle}
            tone="neutral"
            density="compact"
          />
        </div>
        {exportar ? <ExportarPagosEnLinea rows={rows} {...exportar} /> : null}
      </div>
      <Card className="p-0">
        <PagosEnLineaTabla rows={rows} />
      </Card>
    </div>
  )
}
