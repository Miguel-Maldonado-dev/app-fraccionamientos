'use client'

import { Calendar, ListFilter } from 'lucide-react'
import { LabeledSelect } from '@/components/labeled-select'
import { useParametrosUrl } from '@/lib/use-parametros-url'

/** Año, mes y estatus en la URL (`?anio=&mes=&estatus=`); cada cambio regresa a la página 1. */
export function PeriodoFilter({
  anios,
  meses,
  anio,
  mes,
  estatus = null,
  estatusOptions = [],
}: {
  anios: number[]
  meses: { id: number; name: string }[]
  anio: number
  mes: number
  estatus?: string | null
  estatusOptions?: string[]
}) {
  const { actualizar } = useParametrosUrl()

  return (
    <>
      <LabeledSelect
        id="cuotas-anio"
        label="Año"
        icon={Calendar}
        value={String(anio)}
        onChange={(v) => v && actualizar({ anio: v, mes: String(mes) })}
        options={anios.map((a) => ({ value: String(a), label: String(a) }))}
      />
      <LabeledSelect
        id="cuotas-mes"
        label="Mes"
        icon={Calendar}
        value={String(mes)}
        onChange={(v) => v && actualizar({ anio: String(anio), mes: v })}
        options={meses.map((m) => ({ value: String(m.id), label: m.name }))}
      />
      <LabeledSelect
        id="cuotas-estatus"
        label="Estatus"
        icon={ListFilter}
        allLabel="Todos"
        value={estatus}
        onChange={(v) => actualizar({ estatus: v })}
        options={estatusOptions.map((e) => ({ value: e, label: e }))}
      />
    </>
  )
}
