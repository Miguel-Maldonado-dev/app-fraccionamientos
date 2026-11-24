'use client'

import { ListFilter, Pencil, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { FilterBar } from '@/components/filter-bar'
import { LabeledSelect } from '@/components/labeled-select'
import { RowActions } from '@/components/row-actions'
import { DataTable, type Column } from '@/components/data-table'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { FraccionamientoResumen } from '../queries'
import { eliminarFraccionamiento, resumenEliminarFraccionamiento } from '../eliminar-actions'
import { EliminarFraccionamientoDialog } from './eliminar-fraccionamiento-dialog'
import { FraccionamientoDialog, type InstalacionOpcion } from './fraccionamiento-dialog'

const crearColumnas = (
  instalaciones: InstalacionOpcion[] | null,
  onEliminar: (r: FraccionamientoResumen) => void,
): Column<FraccionamientoResumen>[] => [
  {
    key: 'nombre',
    header: 'Nombre',
    cell: (r) => (
      <Link
        href={`/admin/fraccionamientos/${r.id}`}
        className="rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        {r.nombre}
      </Link>
    ),
    sortValue: (r) => r.nombre,
  },
  { key: 'slug', header: 'Slug', cell: (r) => r.slug, sortValue: (r) => r.slug, hideBelow: 'md' },
  {
    key: 'estado',
    header: 'Estado',
    cell: (r) => <StatusBadge status={r.activo ? 'Activo' : 'Inactivo'} />,
    sortValue: (r) => (r.activo ? 'Activo' : 'Inactivo'),
  },
  { key: 'usuarios', header: 'Usuarios', align: 'right', cell: (r) => r.usuarios, sortValue: (r) => r.usuarios },
  {
    key: 'domicilios',
    header: 'Domicilios',
    align: 'right',
    cell: (r) => r.domicilios,
    sortValue: (r) => r.domicilios,
  },
  {
    key: 'acciones',
    header: 'Acciones',
    align: 'right',
    cell: (r) => (
      <div className="flex items-center justify-end gap-1">
        <FraccionamientoDialog
          item={r}
          instalaciones={instalaciones}
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={`Editar ${r.nombre}`}>
              <Pencil aria-hidden="true" />
            </Button>
          }
        />
        <RowActions
          label={`Acciones de ${r.nombre}`}
          items={[{ label: 'Eliminar', icon: Trash2, tone: 'danger', onSelect: () => onEliminar(r) }]}
        />
      </div>
    ),
  },
]

const ESTADO_OPTIONS = [
  { value: 'activos', label: 'Activos' },
  { value: 'inactivos', label: 'Inactivos' },
]

export function FraccionamientosTable({
  rows,
  instalaciones,
}: {
  rows: FraccionamientoResumen[]
  instalaciones: InstalacionOpcion[] | null
}) {
  const [aEliminar, setAEliminar] = useState<FraccionamientoResumen | null>(null)
  const [estado, setEstado] = useState<string | null>(null)
  const visibles = useMemo(
    () => (estado === null ? rows : rows.filter((r) => r.activo === (estado === 'activos'))),
    [rows, estado],
  )
  return (
    <div className="space-y-6">
      <FilterBar onClear={() => setEstado(null)}>
        <LabeledSelect
          id="fracc-estado"
          label="Estado"
          icon={ListFilter}
          allLabel="Todos"
          value={estado}
          onChange={setEstado}
          options={ESTADO_OPTIONS}
        />
      </FilterBar>
      <Card className="p-0">
        {aEliminar ? (
          <EliminarFraccionamientoDialog
            open
            onOpenChange={(v) => !v && setAEliminar(null)}
            fraccionamientoId={aEliminar.id}
            nombre={aEliminar.nombre}
            cargarResumen={resumenEliminarFraccionamiento}
            eliminar={eliminarFraccionamiento}
          />
        ) : null}
        <DataTable
          columns={crearColumnas(instalaciones, setAEliminar)}
          rows={visibles}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/admin/fraccionamientos/${r.id}`}
          entityLabel="fraccionamientos"
          emptyTitle={estado === null ? 'Aún no hay fraccionamientos.' : 'Sin resultados'}
          emptyDescription={
            estado === null
              ? 'Crea el primero con el botón Nuevo fraccionamiento.'
              : 'Ningún fraccionamiento con ese estado.'
          }
        />
      </Card>
    </div>
  )
}
