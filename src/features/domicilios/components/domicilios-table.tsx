'use client'

import { useCallback, useState } from 'react'
import Link from 'next/link'
import { Eye, Trash2 } from 'lucide-react'
import { DataTable, type Column } from '@/components/data-table'
import { PersonCell } from '@/components/person-cell'
import { RowActions, type RowActionItem } from '@/components/row-actions'
import { StatusBadge } from '@/components/status-badge'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/dates'
import type { ActionResult } from '@/lib/action-result'
import type { DomicilioInfo, ResumenEliminar } from '../queries'
import { EliminarDomicilioDialog } from './eliminar-domicilio-dialog'

export type AccionesDomicilios = {
  eliminar: (id: number) => Promise<ActionResult>
  cargarResumen: (id: number) => Promise<ActionResult<ResumenEliminar | null>>
}

function columnas(
  detalleHref: (id: number) => string,
  mostrarEstatus: boolean,
  mostrarTipoCuota: boolean,
  mostrarAcceso: boolean,
  onEliminar?: (r: DomicilioInfo) => void,
  modoServicio = false,
): Column<DomicilioInfo>[] {
  return [
    {
      key: 'direccion',
      header: modoServicio ? 'Nombre' : 'Dirección',
      cell: (r) => {
        const direccion =
          r.id == null ? (
            <span className="font-medium">{r.direccion}</span>
          ) : (
            <Link
              href={detalleHref(r.id)}
              className="rounded-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {r.direccion}
            </Link>
          )
        // En la vista de cuentas de servicio la etiqueta sobra.
        if (!r.es_servicio || modoServicio) return direccion
        return (
          <span className="inline-flex flex-wrap items-center gap-1.5">
            {direccion}
            <Badge variant="primary" title="Cuenta de servicio: sin cuotas ni cobranza">
              Servicio
            </Badge>
          </span>
        )
      },
      sortValue: (r) => r.direccion ?? '',
    },
    {
      key: 'fecha_alta',
      header: 'Fecha de Registro',
      cell: (r) => (r.fecha_alta ? formatDate(r.fecha_alta) : ''),
      sortValue: (r) => r.fecha_alta ?? '',
      hideBelow: 'lg',
    },
    {
      key: 'residente',
      header: 'Residente Principal',
      cell: (r) => <PersonCell name={r.residente_principal} />,
      sortValue: (r) => r.residente_principal ?? '',
      // En celular se prioriza dirección, estatus y acceso.
      hideBelow: 'sm',
    },
    ...(mostrarTipoCuota
      ? [
          {
            key: 'tipo_cuota',
            header: modoServicio ? 'Perfil de acceso' : 'Tipo de cuota',
            // Una cuenta de servicio no tiene tipo de cuota: se muestra su perfil de acceso.
            cell: (r: DomicilioInfo) => (r.es_servicio ? (r.perfil_servicio_nombre ?? '—') : (r.tipo_cuota ?? 'Sin asignar')),
            sortValue: (r: DomicilioInfo) => (r.es_servicio ? (r.perfil_servicio_nombre ?? '') : (r.tipo_cuota ?? '')),
            hideBelow: 'md' as const,
          },
        ]
      : []),
    ...(mostrarEstatus
      ? [
          {
            key: 'estatus',
            header: 'Estatus',
            // Sin cobranza no hay estatus de pago.
            cell: (r: DomicilioInfo) => (r.es_servicio ? <span className="text-muted-foreground">—</span> : <StatusBadge status={r.estatus} />),
            sortValue: (r: DomicilioInfo) => r.estatus ?? '',
          },
        ]
      : []),
    ...(mostrarAcceso
      ? [
          {
            key: 'acceso',
            header: 'Acceso',
            cell: (r: DomicilioInfo) => (
              <span className="inline-flex items-center gap-1.5">
                <StatusBadge status={r.acceso} />
                {r.acceso_manual ? (
                  <Badge variant="info" title="Ajuste manual de un administrador">
                    Manual
                  </Badge>
                ) : null}
              </span>
            ),
            sortValue: (r: DomicilioInfo) => r.acceso ?? '',
          },
        ]
      : []),
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      cell: (r) => (
        <RowActions
          label={`Acciones de ${r.direccion ?? 'domicilio'}`}
          items={[
            { label: 'Ver detalle', icon: Eye, href: detalleHref(r.id!) },
            ...(onEliminar && r.id != null
              ? [{ label: 'Eliminar', icon: Trash2, tone: 'danger', onSelect: () => onEliminar(r) } as RowActionItem]
              : []),
          ]}
        />
      ),
    },
  ]
}

export function DomiciliosTable({
  rows,
  mostrarEstatus = true,
  mostrarTipoCuota = false,
  mostrarAcceso = false,
  hrefBase = '/domicilios',
  emptyDescription = 'Registra el primer domicilio con el botón Nuevo Domicilio.',
  acciones,
  paginacionLocal = true,
  modoServicio = false,
}: {
  rows: DomicilioInfo[]
  /** La consola del super admin no muestra el estado de pago. */
  mostrarEstatus?: boolean
  mostrarTipoCuota?: boolean
  /** Columna del acceso aplicado en access-core (solo con instalación). */
  mostrarAcceso?: boolean
  /** Prefijo de los enlaces al detalle (`<hrefBase>/<id>`); es texto para poder venir de un Server Component. */
  hrefBase?: string
  emptyDescription?: string
  /** Con acciones (solo roles que pueden eliminar) las filas ofrecen "Eliminar". */
  acciones?: AccionesDomicilios
  /** `false`: las filas ya vienen paginadas del servidor. */
  paginacionLocal?: boolean
  /** Lista de cuentas de servicio: "Nombre" y "Perfil de acceso" en vez de dirección y tipo de cuota. */
  modoServicio?: boolean
}) {
  const [objetivo, setObjetivo] = useState<DomicilioInfo | null>(null)
  const [abierto, setAbierto] = useState(false)
  const onEliminar = useCallback((r: DomicilioInfo) => {
    setObjetivo(r)
    setAbierto(true)
  }, [])
  const detalleHref = (id: number) => `${hrefBase}/${id}`
  const columns = columnas(detalleHref, mostrarEstatus, mostrarTipoCuota, mostrarAcceso, acciones ? onEliminar : undefined, modoServicio)
  return (
    <>
    <DataTable
      columns={columns}
      rows={rows}
      getRowKey={(r) => r.id ?? r.direccion ?? ''}
      rowHref={(r) => (r.id == null ? undefined : detalleHref(r.id))}
      entityLabel={modoServicio ? 'cuentas de servicio' : 'domicilios'}
      emptyTitle={modoServicio ? 'Sin cuentas de servicio' : 'Sin domicilios'}
      emptyDescription={emptyDescription}
      paginacionLocal={paginacionLocal}
    />
    {acciones && objetivo?.id != null ? (
      <EliminarDomicilioDialog
        open={abierto}
        onOpenChange={setAbierto}
        domicilioId={objetivo.id}
        direccion={objetivo.direccion ?? ''}
        cargarResumen={acciones.cargarResumen}
        eliminar={acciones.eliminar}
      />
    ) : null}
    </>
  )
}
