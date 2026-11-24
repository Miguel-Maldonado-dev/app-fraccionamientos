'use client'

import { AlertTriangle, CalendarPlus, Clock, Filter, Receipt, Wallet } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { DataTable, type Column } from '@/components/data-table'
import { FilterBar } from '@/components/filter-bar'
import { FormDialog } from '@/components/form-dialog'
import { LabeledSelect } from '@/components/labeled-select'
import { MetricGroup } from '@/components/metric-group'
import { Money } from '@/components/money'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'
import { formatDate } from '@/lib/dates'
import { formatMoney } from '@/lib/format'
import { MESES, nombreMes } from '@/lib/months'
import { MSG_CUOTAS_GENERADAS } from '../messages'
import type { ResumenCobranza } from '../queries'
import { ejecutar } from './ejecutar'

export type FiltroCobranza = 'vencidas' | 'pendientes' | 'al_corriente'

const FILTROS: { value: FiltroCobranza; label: string }[] = [
  { value: 'vencidas', label: 'Con vencidas' },
  { value: 'pendientes', label: 'Con pendientes' },
  { value: 'al_corriente', label: 'Al corriente' },
]

export function filtrarResumen(rows: ResumenCobranza[], filtro: FiltroCobranza | null): ResumenCobranza[] {
  if (filtro === 'vencidas') return rows.filter((r) => r.vencidas > 0)
  if (filtro === 'pendientes') return rows.filter((r) => r.pendientes > 0)
  if (filtro === 'al_corriente') return rows.filter((r) => r.pendientes === 0)
  return rows
}

/** Estatus de la fila: vencido si alguna cuota pendiente ya venció. */
function estatusFila(r: ResumenCobranza): string {
  if (r.vencidas > 0) return 'Vencido'
  if (r.pendientes > 0) return 'Pendiente'
  return 'Al corriente'
}

type Generar = (anio: number, mes: number) => Promise<ActionResult<{ creadas: number; omitidas: number }>>

function GenerarCuotasDialog({ generar, periodo }: { generar: Generar; periodo: { anio: number; mes: number } }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [anio, setAnio] = useState(String(periodo.anio))
  const [mes, setMes] = useState(String(periodo.mes))
  const [enviando, setEnviando] = useState(false)
  const [resumen, setResumen] = useState<{ creadas: number; omitidas: number } | null>(null)

  const cambiar = (v: boolean) => {
    if (v) {
      setAnio(String(periodo.anio))
      setMes(String(periodo.mes))
      setResumen(null)
    }
    setOpen(v)
  }

  async function enviar() {
    setEnviando(true)
    const r = await ejecutar(generar(Number(anio), Number(mes)), MSG_CUOTAS_GENERADAS)
    setEnviando(false)
    if (r) {
      setResumen(r.data)
      router.refresh()
    }
  }

  return (
    <FormDialog
      title="Generar cuotas"
      description="Crea la cuota del mes para cada fraccionamiento activo con mensualidad."
      open={open}
      onOpenChange={cambiar}
      size="sm"
      trigger={
        <Button>
          <CalendarPlus aria-hidden="true" />
          Generar cuotas
        </Button>
      }
      footer={
        resumen ? (
          <Button type="button" onClick={() => cambiar(false)}>
            Listo
          </Button>
        ) : (
          <>
            <Button variant="secondary" type="button" disabled={enviando} onClick={() => cambiar(false)}>
              Cancelar
            </Button>
            <Button type="button" loading={enviando} onClick={enviar}>
              Generar
            </Button>
          </>
        )
      }
    >
      {resumen ? (
        <div className="grid gap-2 text-sm" role="status">
          <p>
            Periodo: <strong>{`${nombreMes(Number(mes))} ${anio}`}</strong>
          </p>
          <p>
            Cuotas creadas: <strong>{resumen.creadas}</strong>
          </p>
          <p>
            Omitidas (ya tenían ese mes): <strong>{resumen.omitidas}</strong>
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4">
          <LabeledSelect
            id="gc-mes"
            label="Mes"
            value={mes}
            onChange={(v) => v && setMes(v)}
            options={MESES.map((m, i) => ({ value: String(i + 1), label: m }))}
          />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="gc-anio" className="text-xs font-medium text-muted-foreground">
              Año
            </Label>
            <Input id="gc-anio" type="number" inputMode="numeric" value={anio} onChange={(e) => setAnio(e.target.value)} />
          </div>
        </div>
      )}
    </FormDialog>
  )
}

/** Cobranza de la plataforma: métricas, fraccionamientos con su situación y generación de cuotas. */
export function CobranzaView({
  rows,
  cobradoMes,
  extrasMes = 0,
  periodo,
  generar,
}: {
  rows: ResumenCobranza[]
  cobradoMes: number
  /** Pagos extra del mes (implementación, instalaciones…), en su propia tarjeta. */
  extrasMes?: number
  periodo: { anio: number; mes: number }
  generar: Generar
}) {
  const [filtro, setFiltro] = useState<FiltroCobranza | null>(null)
  const visibles = useMemo(() => filtrarResumen(rows, filtro), [rows, filtro])
  const pendiente = rows.reduce((s, r) => s + r.importePendiente, 0)
  const vencido = rows.reduce((s, r) => s + r.importeVencido, 0)

  const columnas: Column<ResumenCobranza>[] = [
    {
      key: 'nombre',
      header: 'Fraccionamiento',
      cell: (r) => (
        <span className="font-medium">
          {r.nombre}
          {!r.activo && <span className="ml-2 text-xs text-secondary-foreground">(inactivo)</span>}
        </span>
      ),
      sortValue: (r) => r.nombre,
      tarjeta: 'titulo',
    },
    { key: 'mensualidad', header: 'Mensualidad', cell: (r) => <Money value={r.mensualidad} />, sortValue: (r) => r.mensualidad, align: 'right' },
    { key: 'pendientes', header: 'Pendientes', cell: (r) => r.pendientes, sortValue: (r) => r.pendientes, align: 'right' },
    { key: 'vencidas', header: 'Vencidas', cell: (r) => r.vencidas, sortValue: (r) => r.vencidas, align: 'right' },
    {
      key: 'ultimo',
      header: 'Último pago',
      cell: (r) => (r.ultimoPago ? formatDate(r.ultimoPago) : '—'),
      sortValue: (r) => r.ultimoPago ?? '',
    },
    { key: 'estatus', header: 'Estatus', cell: (r) => <StatusBadge status={estatusFila(r)} />, sortValue: estatusFila },
  ]

  return (
    <div className="space-y-6">
      <MetricGroup
        columns={4}
        density="compact"
        items={[
          { label: `Cobrado en ${nombreMes(periodo.mes).toLowerCase()}`, value: formatMoney(cobradoMes), icon: Wallet, tone: 'success' },
          {
            label: `Extras en ${nombreMes(periodo.mes).toLowerCase()}`,
            value: formatMoney(extrasMes),
            icon: Receipt,
            tone: 'primary',
          },
          { label: 'Pendiente', value: formatMoney(pendiente), icon: Clock, tone: 'info' },
          { label: 'Vencido', value: formatMoney(vencido), icon: AlertTriangle, tone: 'danger' },
        ]}
      />
      <FilterBar
        onClear={filtro ? () => setFiltro(null) : undefined}
        actions={
          <div className={filtro ? undefined : 'md:ml-auto'}>
            <GenerarCuotasDialog generar={generar} periodo={periodo} />
          </div>
        }
      >
        <LabeledSelect
          id="cobranza-filtro"
          label="Estatus"
          icon={Filter}
          value={filtro}
          onChange={(v) => setFiltro(v as FiltroCobranza | null)}
          options={FILTROS}
          allLabel="Todos"
        />
      </FilterBar>
      <Card className="p-0">
        <DataTable
          columns={columnas}
          rows={visibles}
          getRowKey={(r) => r.id}
          rowHref={(r) => `/admin/cobranza/${r.id}`}
          entityLabel="fraccionamientos"
          emptyTitle="Sin fraccionamientos"
          emptyDescription="No hay fraccionamientos con ese estatus."
        />
      </Card>
    </div>
  )
}
