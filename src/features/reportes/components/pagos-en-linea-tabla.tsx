'use client'

import { DataTable, type Column } from '@/components/data-table'
import { Money } from '@/components/money'
import { Badge } from '@/components/ui/badge'
import { formatDate } from '@/lib/dates'
import type { Views } from '@/lib/supabase/types'

type Row = Views<'reporte_pagos_en_linea'>

export const ESTADO_EN_LINEA: Record<string, string> = { pagado: 'Registrado', revisar: 'Por revisar' }

const columns: Column<Row>[] = [
  {
    key: 'fecha',
    header: 'Fecha de pago',
    cell: (r) => (r.fecha_pago ? formatDate(r.fecha_pago) : '—'),
    sortValue: (r) => r.fecha_pago ?? '',
  },
  {
    key: 'domicilio',
    header: 'Domicilio', tarjeta: 'titulo',
    cell: (r) => r.direccion ?? '—',
    sortValue: (r) => r.direccion ?? '',
  },
  {
    key: 'residente',
    header: 'Residente',
    cell: (r) => r.residente ?? '—',
    sortValue: (r) => r.residente ?? '',
  },
  {
    key: 'concepto',
    header: 'Concepto',
    hideBelow: 'md',
    cell: (r) =>
      r.estado === 'revisar' ? (
        <span className="text-sm text-muted-foreground">{r.detalle ?? '—'}</span>
      ) : (
        [r.concepto, r.periodo].filter(Boolean).join(' · ') || '—'
      ),
  },
  {
    key: 'importe',
    header: 'Importe',
    align: 'right',
    cell: (r) => <Money value={r.importe} />,
    sortValue: (r) => r.importe ?? 0,
  },
  {
    key: 'comision',
    header: 'Comisión',
    align: 'right',
    cell: (r) =>
      r.comision === null ? (
        '—'
      ) : (
        <span className="flex flex-col items-end">
          <Money value={r.comision} />
          {r.comision_a_cargo === 'residente' ? (
            <span className="text-xs text-muted-foreground">Residente</span>
          ) : null}
        </span>
      ),
  },
  {
    key: 'referencia',
    header: 'Referencia de Stripe',
    hideBelow: 'lg',
    tarjeta: false,
    cell: (r) => <span className="font-mono text-[13px]">{r.payment_intent_id ?? '—'}</span>,
  },
  {
    key: 'estado',
    header: 'Estado',
    cell: (r) => (
      <Badge variant={r.estado === 'revisar' ? 'warning' : 'success'}>{ESTADO_EN_LINEA[r.estado ?? ''] ?? '—'}</Badge>
    ),
  },
]

export function PagosEnLineaTabla({ rows }: { rows: Row[] }) {
  return (
    <DataTable
      columns={columns}
      rows={rows}
      getRowKey={(r) => r.clave!}
      entityLabel="pagos"
      emptyTitle="Sin pagos"
      emptyDescription="No hay pagos en línea en este periodo"
    />
  )
}
