'use client'

import { ArrowDown, ArrowUp, ArrowUpDown, Calendar, FileText, Landmark } from 'lucide-react'
import { FilterBar } from '@/components/filter-bar'
import { LabeledSelect } from '@/components/labeled-select'
import { MetricStrip } from '@/components/metric-strip'
import { Paginador } from '@/components/paginador'
import { SearchInput } from '@/components/search-input'
import { Card } from '@/components/ui/card'
import { TIPO_MOVIMIENTO } from '@/lib/constants'
import { formatMoney } from '@/lib/format'
import { MESES } from '@/lib/months'
import type { Pagina } from '@/lib/supabase/paginar'
import type { Views } from '@/lib/supabase/types'
import { useBusquedaUrl, useParametrosUrl } from '@/lib/use-parametros-url'
import type { FiltrosMovimientos } from '../filtros'
import type { ResumenMovimientos } from '../queries'
import { ExportarMovimientos } from './exportar-movimientos'
import { MovimientosTable } from './movimientos-table'

const MES_OPTIONS = MESES.map((n, i) => ({ value: String(i + 1), label: n }))
const TIPO_OPTIONS = [
  { value: String(TIPO_MOVIMIENTO.INGRESO), label: 'Ingreso' },
  { value: String(TIPO_MOVIMIENTO.EGRESO), label: 'Egreso' },
]

/** Lista paginada en el servidor: filtros y búsqueda viven en la URL; los totales vienen de SQL. */
export function MovimientosView({
  pagina,
  resumen,
  anios,
  filtros,
  saldo,
  fraccionamientoNombre,
}: {
  pagina: Pagina<Views<'movimientos_info'>>
  resumen: ResumenMovimientos
  anios: number[]
  filtros: FiltrosMovimientos
  saldo: number | null
  fraccionamientoNombre: string
}) {
  const { actualizar } = useParametrosUrl()
  const { texto, setTexto } = useBusquedaUrl()
  const anioOptions = anios.map((a) => ({ value: String(a), label: String(a) }))
  const m = resumen

  return (
    <div className="space-y-6">
      <MetricStrip
        featured={{ label: 'Saldo actual', value: formatMoney(saldo), icon: Landmark, tone: 'primary' }}
        items={[
          { label: 'Ingresos del conjunto', value: formatMoney(m.ingresos), icon: ArrowUp, tone: 'success' },
          { label: 'Egresos del conjunto', value: formatMoney(m.egresos), icon: ArrowDown, tone: 'danger' },
          { label: 'Total de movimientos', value: String(m.total), icon: FileText, tone: 'neutral' },
        ]}
      />
      <FilterBar
        actions={
          <ExportarMovimientos
            total={resumen.total}
            filtros={filtros}
            fraccionamientoNombre={fraccionamientoNombre}
          />
        }
        onClear={() => {
          setTexto('')
          actualizar({ q: null, anio: null, mes: null, tipo: null })
        }}
      >
        <SearchInput
          id="mov-q"
          value={texto}
          onChange={setTexto}
          placeholder="Buscar por referencia o descripción..."
        />
        <LabeledSelect
          id="mov-anio"
          label="Año"
          icon={Calendar}
          allLabel="Todos"
          value={filtros.anio === null ? null : String(filtros.anio)}
          onChange={(v) => actualizar({ anio: v })}
          options={anioOptions}
        />
        <LabeledSelect
          id="mov-mes"
          label="Mes"
          icon={Calendar}
          allLabel="Todos"
          value={filtros.mes === null ? null : String(filtros.mes)}
          onChange={(v) => actualizar({ mes: v })}
          options={MES_OPTIONS}
        />
        <LabeledSelect
          id="mov-tipo"
          label="Tipo"
          icon={ArrowUpDown}
          allLabel="Todos"
          value={filtros.tipo === null ? null : String(filtros.tipo)}
          onChange={(v) => actualizar({ tipo: v })}
          options={TIPO_OPTIONS}
        />
      </FilterBar>
      <Card className="p-0">
        <MovimientosTable rows={pagina.filas} />
      </Card>
      <Paginador pagina={pagina.pagina} paginas={pagina.paginas} total={pagina.total} />
    </div>
  )
}
