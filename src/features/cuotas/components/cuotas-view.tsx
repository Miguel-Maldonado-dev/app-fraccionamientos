'use client'

import { AlertCircle, CircleDollarSign, FileText } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { FilterBar } from '@/components/filter-bar'
import type { MetricCardProps } from '@/components/metric-card'
import { MetricGroup } from '@/components/metric-group'
import { Paginador } from '@/components/paginador'
import { SearchInput } from '@/components/search-input'
import { Card } from '@/components/ui/card'
import { formatMoney } from '@/lib/format'
import { formatPercent, percentOf } from '@/lib/percent'
import type { Pagina } from '@/lib/supabase/paginar'
import { useBusquedaUrl } from '@/lib/use-parametros-url'
import type { CuotaInfo, ResumenCuotasPeriodo } from '../queries'
import { CuotasTable } from './cuotas-table'
import { PeriodoFilter } from './periodo-filter'

export function CuotasView({
  pagina,
  resumen,
  anios,
  meses,
  anio,
  mes,
  estatus,
  estatusOptions,
}: {
  /** Página de cuotas ya filtrada en el servidor (año, mes, estatus y `?q=`). */
  pagina: Pagina<CuotaInfo>
  /** Métricas de todas las páginas con los mismos filtros. */
  resumen: ResumenCuotasPeriodo
  anios: number[]
  meses: { id: number; name: string }[]
  anio: number
  mes: number
  estatus: string | null
  estatusOptions: string[]
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { texto, setTexto } = useBusquedaUrl()
  const mesNombre = meses.find((x) => x.id === mes)?.name ?? ''
  const pctPendientes = percentOf(resumen.pendientes, resumen.total)

  function clear() {
    setTexto('')
    router.replace(pathname)
  }

  const items: MetricCardProps[] = [
    {
      label: 'Total de registros',
      value: String(resumen.total),
      icon: FileText,
      tone: 'primary',
      helper: 'del periodo seleccionado',
    },
    {
      label: 'Importe total',
      value: formatMoney(resumen.importeTotal),
      icon: CircleDollarSign,
      tone: 'success',
      helper: `${mesNombre} ${anio}`,
    },
    {
      label: 'Pendientes',
      value: String(resumen.pendientes),
      icon: AlertCircle,
      tone: 'danger',
      badge:
        pctPendientes !== null
          ? { text: formatPercent(pctPendientes), tone: resumen.pendientes > 0 ? 'danger' : 'neutral' }
          : undefined,
    },
  ]

  return (
    <div className="space-y-6">
      <MetricGroup items={items} />
      <FilterBar onClear={clear}>
        <SearchInput id="cuotas-q" value={texto} onChange={setTexto} placeholder="Buscar por dirección o residente..." />
        <PeriodoFilter
          anios={anios}
          meses={meses}
          anio={anio}
          mes={mes}
          estatus={estatus}
          estatusOptions={estatusOptions}
        />
      </FilterBar>
      <Card className="p-0">
        <CuotasTable rows={pagina.filas} />
        <div className="px-4">
          <Paginador pagina={pagina.pagina} paginas={pagina.paginas} total={pagina.total} />
        </div>
      </Card>
    </div>
  )
}
