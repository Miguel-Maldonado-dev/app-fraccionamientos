'use client'

import { FileText, Plus, Receipt, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTable, type Column } from '@/components/data-table'
import { FormDialog } from '@/components/form-dialog'
import { LabeledSelect } from '@/components/labeled-select'
import { Money } from '@/components/money'
import { RowActions, type RowActionItem } from '@/components/row-actions'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ReciboDialog } from '@/features/pagos/components/recibo-dialog'
import type { ActionResult } from '@/lib/action-result'
import { formatDate } from '@/lib/dates'
import { MSG_PAGO_EXTRA_ELIMINADO, MSG_PAGO_EXTRA_REGISTRADO } from '../messages'
import type { PagoExtraPlataforma } from '../queries'
import type { PagoExtraInput } from '../schemas'
import { ejecutar } from './ejecutar'

export const urlReciboExtra = (pagoId: number) => `/api/cobranza/recibos-extra/${pagoId}`

type Metodo = { id: number; name: string }

export type AccionesPagosExtra = {
  registrar: (input: PagoExtraInput) => Promise<ActionResult<{ pagoId: number }>>
  /** Solo super admin; sin ella no se ofrece 'Eliminar'. */
  eliminar?: (fraccionamientoId: number, pagoId: number) => Promise<ActionResult>
}

function NuevoPagoExtraDialog({
  fraccionamientoId,
  metodos,
  hoy,
  registrar,
}: {
  fraccionamientoId: number
  metodos: Metodo[]
  hoy: string
  registrar: AccionesPagosExtra['registrar']
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [concepto, setConcepto] = useState('')
  const [importe, setImporte] = useState('')
  const [fecha, setFecha] = useState(hoy)
  const [metodo, setMetodo] = useState<string | null>(null)
  const [referencia, setReferencia] = useState('')
  const [enviando, setEnviando] = useState(false)

  function cambiar(v: boolean) {
    if (v) {
      setConcepto('')
      setImporte('')
      setFecha(hoy)
      setMetodo(metodos[0] ? String(metodos[0].id) : null)
      setReferencia('')
    }
    setOpen(v)
  }

  const valido = concepto.trim().length >= 3 && Number(importe) > 0 && Boolean(fecha) && fecha <= hoy && metodo !== null

  async function enviar() {
    setEnviando(true)
    const r = await ejecutar(
      registrar({
        fraccionamientoId,
        concepto,
        importe: Number(importe),
        fechaPago: fecha,
        metodoPagoId: Number(metodo),
        referencia,
      }),
      MSG_PAGO_EXTRA_REGISTRADO,
    )
    setEnviando(false)
    if (r) {
      setOpen(false)
      router.refresh()
    }
  }

  return (
    <FormDialog
      title="Nuevo pago extra"
      description="Cargo único: implementación, instalaciones extra, etc."
      open={open}
      onOpenChange={cambiar}
      size="sm"
      trigger={
        <Button size="sm">
          <Plus aria-hidden="true" />
          Nuevo pago extra
        </Button>
      }
      footer={
        <>
          <Button variant="secondary" type="button" disabled={enviando} onClick={() => cambiar(false)}>
            Cancelar
          </Button>
          <Button type="button" loading={enviando} disabled={!valido} onClick={enviar}>
            Registrar pago
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pe-concepto" className="text-xs font-medium text-muted-foreground">
            Concepto
          </Label>
          <Input id="pe-concepto" maxLength={200} value={concepto} onChange={(e) => setConcepto(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pe-importe" className="text-xs font-medium text-muted-foreground">
              Importe (MXN)
            </Label>
            <Input
              id="pe-importe"
              type="number"
              inputMode="decimal"
              min={0}
              step="0.01"
              value={importe}
              onChange={(e) => setImporte(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pe-fecha" className="text-xs font-medium text-muted-foreground">
              Fecha de pago
            </Label>
            <Input id="pe-fecha" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
          </div>
        </div>
        <LabeledSelect
          id="pe-metodo"
          label="Método de pago"
          value={metodo}
          onChange={setMetodo}
          options={metodos.map((m) => ({ value: String(m.id), label: m.name }))}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pe-referencia" className="text-xs font-medium text-muted-foreground">
            Referencia (opcional)
          </Label>
          <Input
            id="pe-referencia"
            maxLength={200}
            placeholder="Folio de transferencia, nota…"
            value={referencia}
            onChange={(e) => setReferencia(e.target.value)}
          />
        </div>
      </div>
    </FormDialog>
  )
}

/** Pagos extra de un fraccionamiento (cargos únicos) con su recibo. */
export function PagosExtraSection({
  fraccionamientoId,
  pagos,
  metodos,
  hoy,
  acciones,
}: {
  fraccionamientoId: number
  pagos: PagoExtraPlataforma[]
  metodos: Metodo[]
  hoy: string
  acciones: AccionesPagosExtra
}) {
  const router = useRouter()
  const [recibo, setRecibo] = useState<number | null>(null)
  const [eliminar, setEliminar] = useState<PagoExtraPlataforma | null>(null)

  function itemsDe(p: PagoExtraPlataforma): RowActionItem[] {
    const items: RowActionItem[] = [{ label: 'Recibo', icon: FileText, onSelect: () => setRecibo(p.id) }]
    if (acciones.eliminar) items.push({ label: 'Eliminar', icon: Trash2, tone: 'danger', onSelect: () => setEliminar(p) })
    return items
  }

  const columnas: Column<PagoExtraPlataforma>[] = [
    { key: 'fecha', header: 'Fecha', cell: (p) => formatDate(p.fechaPago), sortValue: (p) => p.fechaPago },
    { key: 'concepto', header: 'Concepto', cell: (p) => p.concepto, sortValue: (p) => p.concepto, tarjeta: 'titulo' },
    { key: 'importe', header: 'Importe', cell: (p) => <Money value={p.importe} />, sortValue: (p) => p.importe, align: 'right' },
    {
      key: 'metodo',
      header: 'Método',
      cell: (p) => (
        <span className="text-sm">
          {p.metodo}
          {p.referencia ? ` · ${p.referencia}` : ''}
        </span>
      ),
      hideBelow: 'md',
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      cell: (p) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            title="Recibo"
            aria-label={`Recibo de ${p.concepto}`}
            onClick={() => setRecibo(p.id)}
          >
            <Receipt aria-hidden="true" />
          </Button>
          <RowActions items={itemsDe(p)} label={`Acciones de ${p.concepto}`} />
        </div>
      ),
    },
  ]

  return (
    <SectionCard
      title="Pagos extra"
      description="Cargos únicos: implementación, instalaciones extra, etc."
      flush
      action={
        <NuevoPagoExtraDialog
          fraccionamientoId={fraccionamientoId}
          metodos={metodos}
          hoy={hoy}
          registrar={acciones.registrar}
        />
      }
    >
      <DataTable
        columns={columnas}
        rows={pagos}
        getRowKey={(p) => p.id}
        entityLabel="pagos extra"
        emptyTitle="Sin pagos extra"
        emptyDescription="Registra un cargo único con “Nuevo pago extra”."
        variante="tarjeta"
      />
      {recibo !== null && (
        <ReciboDialog pagoId={recibo} url={urlReciboExtra(recibo)} open onOpenChange={(v) => !v && setRecibo(null)} />
      )}
      {eliminar && acciones.eliminar && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && setEliminar(null)}
          title="Eliminar pago extra"
          description={`Se eliminará el pago “${eliminar.concepto}” y su recibo dejará de estar disponible.`}
          confirmLabel="Eliminar"
          onConfirm={async () => {
            if (!acciones.eliminar) return
            if (await ejecutar(acciones.eliminar(fraccionamientoId, eliminar.id), MSG_PAGO_EXTRA_ELIMINADO)) {
              setEliminar(null)
              router.refresh()
            }
          }}
        />
      )}
    </SectionCard>
  )
}
