'use client'

import { Building2, FileText, Home, KeyRound, ListFilter } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { FilterBar } from '@/components/filter-bar'
import { LabeledSelect } from '@/components/labeled-select'
import type { MetricCardProps } from '@/components/metric-card'
import { MetricGroup } from '@/components/metric-group'
import { Paginador } from '@/components/paginador'
import { SearchInput } from '@/components/search-input'
import { Card } from '@/components/ui/card'
import { formatPercent, percentOf } from '@/lib/percent'
import type { Pagina } from '@/lib/supabase/paginar'
import { useBusquedaUrl, useParametrosUrl } from '@/lib/use-parametros-url'
import type { DomicilioInfo, FiltrosDomicilios, ResumenDomicilios } from '../queries'
import { ACCESO_OPTIONS } from './domicilios-filters'
import { DomiciliosTable, type AccionesDomicilios } from './domicilios-table'

const ESTATUS_OPTIONS = [
  { value: 'Al corriente', label: 'Al corriente' },
  { value: 'Moroso', label: 'Moroso' },
]

/**
 * Domicilios del fraccionamiento (administrador, tesorero y comité): búsqueda y filtros en la URL
 * (`?q=&estatus=&tipo=&acceso=&pagina=`); la lista y las métricas vienen filtradas del servidor.
 */
export function DomiciliosGestionView({
  pagina,
  resumen,
  filtros,
  tiposCuota,
  mostrarAcceso = false,
  acciones,
}: {
  pagina: Pagina<DomicilioInfo>
  resumen: ResumenDomicilios
  filtros: FiltrosDomicilios
  tiposCuota: { value: string; label: string }[]
  /** Columna y filtro del acceso aplicado en access-core: solo si el fraccionamiento tiene instalación. */
  mostrarAcceso?: boolean
  acciones?: AccionesDomicilios
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { actualizar } = useParametrosUrl()
  const { texto, setTexto } = useBusquedaUrl()
  const pctAlCorriente = percentOf(resumen.alCorriente, resumen.total)
  const pctMorosos = percentOf(resumen.morosos, resumen.total)

  const items: MetricCardProps[] = [
    { label: 'Total de unidades', value: String(resumen.total), icon: Building2, tone: 'primary' },
    {
      label: 'Al corriente',
      value: String(resumen.alCorriente),
      icon: Home,
      tone: 'success',
      badge: pctAlCorriente !== null ? { text: formatPercent(pctAlCorriente), tone: 'success' } : undefined,
    },
    {
      label: 'Morosos',
      value: String(resumen.morosos),
      icon: Home,
      tone: 'danger',
      badge:
        pctMorosos !== null
          ? { text: formatPercent(pctMorosos), tone: resumen.morosos > 0 ? 'danger' : 'neutral' }
          : undefined,
    },
  ]

  return (
    <div className="space-y-6">
      <MetricGroup items={items} />
      <FilterBar
        onClear={() => {
          setTexto('')
          router.replace(pathname)
        }}
      >
        <SearchInput id="dom-q" value={texto} onChange={setTexto} placeholder="Buscar por dirección o residente..." />
        <LabeledSelect
          id="dom-tipo-cuota"
          label="Tipo de cuota"
          icon={FileText}
          allLabel="Todos"
          value={filtros.tipoCuota}
          onChange={(v) => actualizar({ tipo: v })}
          options={tiposCuota}
        />
        <LabeledSelect
          id="dom-estatus"
          label="Estatus"
          icon={ListFilter}
          allLabel="Todos"
          value={filtros.estatus}
          onChange={(v) => actualizar({ estatus: v })}
          options={ESTATUS_OPTIONS}
        />
        {mostrarAcceso && (
          <LabeledSelect
            id="dom-acceso"
            label="Acceso"
            icon={KeyRound}
            allLabel="Todos"
            value={filtros.acceso}
            onChange={(v) => actualizar({ acceso: v })}
            options={ACCESO_OPTIONS}
          />
        )}
      </FilterBar>
      <Card className="p-0">
        <DomiciliosTable
          rows={pagina.filas}
          mostrarEstatus
          mostrarTipoCuota
          mostrarAcceso={mostrarAcceso}
          acciones={acciones}
          paginacionLocal={false}
          emptyDescription={
            filtros.q || filtros.estatus || filtros.tipoCuota || filtros.acceso
              ? 'No hay domicilios con los filtros seleccionados.'
              : undefined
          }
        />
        <div className="px-4">
          <Paginador pagina={pagina.pagina} paginas={pagina.paginas} total={pagina.total} />
        </div>
      </Card>
    </div>
  )
}
