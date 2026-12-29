'use client'

import { useMemo, useState } from 'react'
import { Building2, FileText, Home, KeyRound, ListFilter } from 'lucide-react'
import { FilterBar } from '@/components/filter-bar'
import { LabeledSelect } from '@/components/labeled-select'
import type { MetricCardProps } from '@/components/metric-card'
import { MetricGroup } from '@/components/metric-group'
import { SearchInput } from '@/components/search-input'
import { Card } from '@/components/ui/card'
import { formatPercent } from '@/lib/percent'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import type { DomicilioInfo } from '../queries'
import {
  ACCESO_OPTIONS,
  domiciliosMetrics,
  filterDomicilios,
  opcionesTipoCuota,
} from './domicilios-filters'
import { DomiciliosTable, type AccionesDomicilios } from './domicilios-table'

const ESTATUS_OPTIONS = [
  { value: 'Al corriente', label: 'Al corriente' },
  { value: 'Moroso', label: 'Moroso' },
]

export function DomiciliosView({
  rows,
  mostrarEstatus = true,
  mostrarTipoCuota = true,
  mostrarAcceso = false,
  maxDomicilios,
  hrefBase,
  emptyDescription,
  acciones,
}: {
  rows: DomicilioInfo[]
  /** Con `false` (consola del super admin) no hay estatus, métricas de pago ni filtro de estatus. */
  mostrarEstatus?: boolean
  mostrarTipoCuota?: boolean
  /** Columna y filtro del acceso aplicado en access-core: solo si el fraccionamiento tiene instalación. */
  mostrarAcceso?: boolean
  /** Solo la consola: el total se muestra como "N de M" (el administrador no ve el tope). */
  maxDomicilios?: number
  hrefBase?: string
  emptyDescription?: string
  acciones?: AccionesDomicilios
}) {
  const [query, setQuery] = useState('')
  const debouncedQuery = useDebouncedValue(query, 300)
  const [estatus, setEstatus] = useState<string | null>(null)
  const [tipoCuota, setTipoCuota] = useState<string | null>(null)
  const [acceso, setAcceso] = useState<string | null>(null)
  const tiposCuota = useMemo(() => opcionesTipoCuota(rows), [rows])

  const filtradas = useMemo(
    () => filterDomicilios(rows, { query: debouncedQuery, estatus, tipoCuota, acceso: mostrarAcceso ? acceso : null }),
    [rows, debouncedQuery, estatus, tipoCuota, acceso, mostrarAcceso],
  )
  const m = useMemo(() => domiciliosMetrics(filtradas), [filtradas])

  // Con tope (consola) se cuenta sobre todos los domicilios, no solo los filtrados.
  const total: MetricCardProps = {
    label: 'Total de unidades',
    // Las cuentas de servicio no cuentan para el tope (igual que en la base).
    value: maxDomicilios === undefined ? String(m.total) : `${rows.filter((r) => !r.es_servicio).length} de ${maxDomicilios}`,
    icon: Building2,
    tone: 'primary',
  }
  const metricasPago: MetricCardProps[] = [
    {
      label: 'Al corriente',
      value: String(m.alCorriente),
      icon: Home,
      tone: 'success',
      badge: m.pctAlCorriente !== null ? { text: formatPercent(m.pctAlCorriente), tone: 'success' } : undefined,
    },
    {
      label: 'Morosos',
      value: String(m.morosos),
      icon: Home,
      tone: 'danger',
      badge:
        m.pctMorosos !== null
          ? { text: formatPercent(m.pctMorosos), tone: m.morosos > 0 ? 'danger' : 'neutral' }
          : undefined,
    },
  ]
  const items = mostrarEstatus ? [total, ...metricasPago] : [total]

  return (
    <div className="space-y-6">
      <MetricGroup items={items} />
      <FilterBar
        onClear={() => {
          setQuery('')
          setEstatus(null)
          setTipoCuota(null)
          setAcceso(null)
        }}
      >
        <SearchInput id="dom-q" value={query} onChange={setQuery} placeholder="Buscar por dirección o residente..." />
        {mostrarTipoCuota && (
          <LabeledSelect
            id="dom-tipo-cuota"
            label="Tipo de cuota"
            icon={FileText}
            allLabel="Todos"
            value={tipoCuota}
            onChange={setTipoCuota}
            options={tiposCuota}
          />
        )}
        {mostrarEstatus && (
          <LabeledSelect
            id="dom-estatus"
            label="Estatus"
            icon={ListFilter}
            allLabel="Todos"
            value={estatus}
            onChange={setEstatus}
            options={ESTATUS_OPTIONS}
          />
        )}
        {mostrarAcceso && (
          <LabeledSelect
            id="dom-acceso"
            label="Acceso"
            icon={KeyRound}
            allLabel="Todos"
            value={acceso}
            onChange={setAcceso}
            options={ACCESO_OPTIONS}
          />
        )}
      </FilterBar>
      <Card className="p-0">
        <DomiciliosTable
          rows={filtradas}
          mostrarEstatus={mostrarEstatus}
          mostrarTipoCuota={mostrarTipoCuota}
          mostrarAcceso={mostrarAcceso}
          hrefBase={hrefBase}
          emptyDescription={emptyDescription}
          acciones={acciones}
        />
      </Card>
    </div>
  )
}
