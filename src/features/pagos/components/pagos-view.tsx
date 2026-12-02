'use client'

import { Calendar, CreditCard, DollarSign, FileText, Tag } from 'lucide-react'
import { FilterBar } from '@/components/filter-bar'
import { LabeledSelect } from '@/components/labeled-select'
import type { MetricCardProps } from '@/components/metric-card'
import { MetricGroup } from '@/components/metric-group'
import { Paginador } from '@/components/paginador'
import { SearchInput } from '@/components/search-input'
import { Card } from '@/components/ui/card'
import { formatMoney } from '@/lib/format'
import { MESES } from '@/lib/months'
import type { Pagina } from '@/lib/supabase/paginar'
import { useBusquedaUrl, useParametrosUrl } from '@/lib/use-parametros-url'
import type { FiltrosPagos } from '../filtros'
import type { PagoInfo, ResumenPagos } from '../queries'
import { PagosTable } from './pagos-table'

const MES_OPTIONS = MESES.map((n, i) => ({ value: String(i + 1), label: n }))

/** Lista paginada en el servidor: filtros y búsqueda viven en la URL; los totales vienen de SQL. */
export function PagosView({
  pagina,
  resumen,
  opciones,
  filtros,
}: {
  pagina: Pagina<PagoInfo>
  resumen: ResumenPagos
  opciones: { anios: number[]; conceptos: string[] }
  filtros: FiltrosPagos
}) {
  const { actualizar } = useParametrosUrl()
  const { texto, setTexto } = useBusquedaUrl()
  const anioOptions = opciones.anios.map((a) => ({ value: String(a), label: String(a) }))
  const conceptoOptions = opciones.conceptos.map((c) => ({ value: c, label: c }))

  const helper = 'del conjunto filtrado'
  const items: MetricCardProps[] = [
    { label: 'Total de pagos', value: String(resumen.total), icon: CreditCard, tone: 'primary', helper },
    { label: 'Importe recaudado', value: formatMoney(resumen.importe), icon: DollarSign, tone: 'success', helper },
    { label: 'Pagos extra', value: String(resumen.extras), icon: FileText, tone: 'info', helper },
  ]

  return (
    <div className="space-y-6">
      <MetricGroup items={items} />
      <FilterBar
        onClear={() => {
          setTexto('')
          actualizar({ q: null, anio: null, mes: null, concepto: null })
        }}
      >
        <SearchInput
          id="pagos-q"
          value={texto}
          onChange={setTexto}
          placeholder="Buscar por referencia, concepto o domicilio..."
        />
        <LabeledSelect
          id="pagos-anio"
          label="Año"
          icon={Calendar}
          allLabel="Todos"
          value={filtros.anio === null ? null : String(filtros.anio)}
          onChange={(v) => actualizar({ anio: v })}
          options={anioOptions}
        />
        <LabeledSelect
          id="pagos-mes"
          label="Mes"
          icon={Calendar}
          allLabel="Todos"
          value={filtros.mes === null ? null : String(filtros.mes)}
          onChange={(v) => actualizar({ mes: v })}
          options={MES_OPTIONS}
        />
        <LabeledSelect
          id="pagos-concepto"
          label="Concepto"
          icon={Tag}
          allLabel="Todos"
          value={filtros.concepto}
          onChange={(v) => actualizar({ concepto: v })}
          options={conceptoOptions}
        />
      </FilterBar>
      <Card className="p-0">
        <PagosTable rows={pagina.filas} />
      </Card>
      <Paginador pagina={pagina.pagina} paginas={pagina.paginas} total={pagina.total} />
    </div>
  )
}
