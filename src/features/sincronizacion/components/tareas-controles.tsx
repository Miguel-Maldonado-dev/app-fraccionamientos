'use client'

import { LabeledSelect } from '@/components/labeled-select'
import { Paginador } from '@/components/paginador'
import { useParametrosUrl } from '@/lib/use-parametros-url'

export type PaginacionTareas = { pagina: number; paginas: number; total: number }

const OPCIONES = [
  { value: 'pendiente', label: 'Pendientes' },
  { value: 'error', label: 'Con error' },
]

/** Filtro de estado (`?estadoTarea=`) de las tareas abiertas. */
export function FiltroEstadoTareas() {
  const { valor, actualizar } = useParametrosUrl()
  return (
    <LabeledSelect
      id="sync-estado"
      label="Estado"
      value={valor('estadoTarea')}
      onChange={(v) => actualizar({ estadoTarea: v })}
      options={OPCIONES}
      allLabel="Todas"
    />
  )
}

export function PaginadorTareas({ paginacion }: { paginacion: PaginacionTareas }) {
  return <Paginador pagina={paginacion.pagina} paginas={paginacion.paginas} total={paginacion.total} />
}
