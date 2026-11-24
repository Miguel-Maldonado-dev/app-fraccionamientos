'use client'

import { Ban, Banknote, FileText, Receipt, RotateCcw, Save, Trash2, Undo2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { ReciboDialog } from '@/features/pagos/components/recibo-dialog'
import { DataTable, type Column } from '@/components/data-table'
import { FormDialog } from '@/components/form-dialog'
import { LabeledSelect } from '@/components/labeled-select'
import { Money } from '@/components/money'
import { RowActions, type RowActionItem } from '@/components/row-actions'
import { SectionCard } from '@/components/section-card'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import type { ActionResult } from '@/lib/action-result'
import { formatDate } from '@/lib/dates'
import { nombreMes } from '@/lib/months'
import { estatusVisible } from '../estatus'
import {
  MSG_CUOTA_CANCELADA,
  MSG_CUOTA_ELIMINADA,
  MSG_CUOTA_REACTIVADA,
  MSG_MENSUALIDAD_GUARDADA,
  MSG_PAGO_ELIMINADO,
  MSG_PAGO_REGISTRADO,
} from '../messages'
import type { CuotaPlataforma, PagoExtraPlataforma, ResumenCobranza } from '../queries'
import type { CrearCuotaInput, RegistrarPagoInput } from '../schemas'
import { NuevaCuotaDialog } from './nueva-cuota-dialog'
import { PagosExtraSection, type AccionesPagosExtra } from './pagos-extra-section'
import { ejecutar } from './ejecutar'

export type AccionesCobranzaDetalle = {
  /** Solo super admin; sin ella la mensualidad se muestra de solo lectura. */
  guardarMensualidad?: (fraccionamientoId: number, mensualidad: number, diaVencimiento: number) => Promise<ActionResult>
  registrarPago: (fraccionamientoId: number, input: RegistrarPagoInput) => Promise<ActionResult<{ pagoId: number }>>
  /** Solo super admin; sin ella no se ofrece 'Eliminar pago'. */
  eliminarPago?: (fraccionamientoId: number, pagoId: number) => Promise<ActionResult>
  cancelar: (fraccionamientoId: number, cuotaId: number, motivo: string) => Promise<ActionResult>
  reactivar: (fraccionamientoId: number, cuotaId: number) => Promise<ActionResult>
  crearCuota: (input: CrearCuotaInput) => Promise<ActionResult<{ cuotaId: number }>>
  /** Solo super admin; sin ella no se ofrece 'Eliminar cuota' en las canceladas. */
  eliminarCuota?: (fraccionamientoId: number, cuotaId: number) => Promise<ActionResult>
  pagosExtra: AccionesPagosExtra
}

type Metodo = { id: number; name: string }

const periodo = (c: CuotaPlataforma) => `${nombreMes(c.mes)} ${c.anio}`

export const urlRecibo = (pagoId: number) => `/api/cobranza/recibos/${pagoId}`

function MensualidadForm({
  fraccionamiento,
  guardar,
}: {
  fraccionamiento: ResumenCobranza
  guardar: NonNullable<AccionesCobranzaDetalle['guardarMensualidad']>
}) {
  const router = useRouter()
  const [valor, setValor] = useState(String(fraccionamiento.mensualidad))
  const [dia, setDia] = useState(String(fraccionamiento.diaVencimiento))
  const [enviando, setEnviando] = useState(false)
  const numero = Number(valor)
  const diaNum = Number(dia)
  const diaInvalido = !Number.isInteger(diaNum) || diaNum < 1 || diaNum > 28
  const invalido = valor.trim() === '' || !Number.isFinite(numero) || numero < 0 || diaInvalido
  const sinCambios = !invalido && numero === fraccionamiento.mensualidad && diaNum === fraccionamiento.diaVencimiento

  return (
    <form
      suppressHydrationWarning
      className="flex flex-col gap-3 sm:flex-row sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault()
        setEnviando(true)
        const r = await ejecutar(guardar(fraccionamiento.id, numero, diaNum), MSG_MENSUALIDAD_GUARDADA)
        setEnviando(false)
        if (r) router.refresh()
      }}
    >
      <div className="flex flex-col gap-1.5 sm:w-56">
        <Label htmlFor="cobranza-mensualidad" className="text-xs font-medium text-muted-foreground">
          Mensualidad (MXN)
        </Label>
        <Input
          id="cobranza-mensualidad"
          type="number"
          inputMode="decimal"
          min={0}
          step="0.01"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5 sm:w-40">
        <Label htmlFor="cobranza-dia" className="text-xs font-medium text-muted-foreground">
          Día de vencimiento
        </Label>
        <Input
          id="cobranza-dia"
          type="number"
          inputMode="numeric"
          min={1}
          max={28}
          step={1}
          value={dia}
          onChange={(e) => setDia(e.target.value)}
          aria-invalid={diaInvalido || undefined}
        />
      </div>
      <Button type="submit" loading={enviando} disabled={invalido || sinCambios}>
        <Save aria-hidden="true" />
        Guardar
      </Button>
      {fraccionamiento.mensualidad === 0 && (
        <p className="text-xs text-secondary-foreground sm:self-center">Sin mensualidad no se le generan cuotas.</p>
      )}
    </form>
  )
}

function RegistrarPagoDialog({
  cuota,
  metodos,
  hoy,
  onClose,
  registrar,
}: {
  cuota: CuotaPlataforma
  metodos: Metodo[]
  hoy: string
  onClose: (hecho: boolean) => void
  registrar: (input: RegistrarPagoInput) => Promise<ActionResult<{ pagoId: number }>>
}) {
  const [fecha, setFecha] = useState(hoy)
  const [metodo, setMetodo] = useState<string | null>(metodos[0] ? String(metodos[0].id) : null)
  const [referencia, setReferencia] = useState('')
  const [enviando, setEnviando] = useState(false)

  return (
    <FormDialog
      title="Registrar pago"
      description={`${periodo(cuota)} · importe fijo de la cuota.`}
      open
      onOpenChange={(v) => !v && onClose(false)}
      size="sm"
      footer={
        <>
          <Button variant="secondary" type="button" disabled={enviando} onClick={() => onClose(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            loading={enviando}
            disabled={!fecha || !metodo}
            onClick={async () => {
              setEnviando(true)
              const r = await ejecutar(
                registrar({ cuotaId: cuota.id, fechaPago: fecha, metodoPagoId: Number(metodo), referencia }),
                MSG_PAGO_REGISTRADO,
              )
              setEnviando(false)
              if (r) onClose(true)
            }}
          >
            Registrar pago
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <p className="text-sm">
          Importe: <Money value={cuota.importe} />
        </p>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pp-fecha" className="text-xs font-medium text-muted-foreground">
            Fecha de pago
          </Label>
          <Input id="pp-fecha" type="date" value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value)} />
        </div>
        <LabeledSelect
          id="pp-metodo"
          label="Método de pago"
          value={metodo}
          onChange={setMetodo}
          options={metodos.map((m) => ({ value: String(m.id), label: m.name }))}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pp-referencia" className="text-xs font-medium text-muted-foreground">
            Referencia (opcional)
          </Label>
          <Input
            id="pp-referencia"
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

function CancelarDialog({
  cuota,
  onClose,
  cancelar,
}: {
  cuota: CuotaPlataforma
  onClose: (hecho: boolean) => void
  cancelar: (motivo: string) => Promise<ActionResult>
}) {
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const corto = motivo.trim().length < 3
  return (
    <FormDialog
      title="Cancelar cuota"
      description={`La cuota de ${periodo(cuota)} dejará de cobrarse. Podrás reactivarla después.`}
      open
      onOpenChange={(v) => !v && onClose(false)}
      size="sm"
      footer={
        <>
          <Button variant="secondary" type="button" disabled={enviando} onClick={() => onClose(false)}>
            Volver
          </Button>
          <Button
            variant="destructive"
            type="button"
            loading={enviando}
            disabled={corto}
            onClick={async () => {
              setEnviando(true)
              const r = await ejecutar(cancelar(motivo), MSG_CUOTA_CANCELADA)
              setEnviando(false)
              if (r) onClose(true)
            }}
          >
            Cancelar cuota
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="cc-motivo" className="text-xs font-medium text-muted-foreground">
          Motivo
        </Label>
        <Textarea id="cc-motivo" maxLength={500} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
        <p className="text-xs text-secondary-foreground">Obligatorio, mínimo 3 caracteres.</p>
      </div>
    </FormDialog>
  )
}

type Dialogo = { tipo: 'pago' | 'cancelar' | 'eliminar' | 'eliminarCuota'; cuota: CuotaPlataforma } | null

/** Detalle de cobranza de un fraccionamiento: mensualidad y cuotas con sus acciones. */
export function CobranzaDetalleView({
  fraccionamiento,
  cuotas,
  pagosExtra = [],
  metodos,
  hoy,
  acciones,
}: {
  fraccionamiento: ResumenCobranza
  cuotas: CuotaPlataforma[]
  pagosExtra?: PagoExtraPlataforma[]
  metodos: Metodo[]
  hoy: string
  acciones: AccionesCobranzaDetalle
}) {
  const router = useRouter()
  const [dialogo, setDialogo] = useState<Dialogo>(null)
  // Mismo diálogo que los recibos de domicilios (vista previa, Descargar e Imprimir).
  const [recibo, setRecibo] = useState<number | null>(null)
  const fid = fraccionamiento.id
  const cerrar = (hecho: boolean) => {
    setDialogo(null)
    if (hecho) router.refresh()
  }

  function itemsDe(c: CuotaPlataforma): RowActionItem[] {
    if (c.estatus === 'pagado' && c.pago) {
      const pagoId = c.pago.id
      return [
        { label: 'Recibo', icon: FileText, onSelect: () => setRecibo(pagoId) },
        ...(acciones.eliminarPago
          ? [
              {
                label: 'Eliminar pago',
                icon: Undo2,
                tone: 'danger',
                onSelect: () => setDialogo({ tipo: 'eliminar', cuota: c }),
              } as RowActionItem,
            ]
          : []),
      ]
    }
    if (c.estatus === 'cancelada') {
      return [
        {
          label: 'Reactivar',
          icon: RotateCcw,
          onSelect: async () => {
            if (await ejecutar(acciones.reactivar(fid, c.id), MSG_CUOTA_REACTIVADA)) router.refresh()
          },
        },
        ...(acciones.eliminarCuota
          ? [
              {
                label: 'Eliminar cuota',
                icon: Trash2,
                tone: 'danger',
                onSelect: () => setDialogo({ tipo: 'eliminarCuota', cuota: c }),
              } as RowActionItem,
            ]
          : []),
      ]
    }
    return [
      { label: 'Registrar pago', icon: Banknote, onSelect: () => setDialogo({ tipo: 'pago', cuota: c }) },
      { label: 'Cancelar', icon: Ban, tone: 'danger', onSelect: () => setDialogo({ tipo: 'cancelar', cuota: c }) },
    ]
  }

  const columnas: Column<CuotaPlataforma>[] = [
    { key: 'periodo', header: 'Periodo', cell: periodo, sortValue: (c) => c.anio * 100 + c.mes, tarjeta: 'titulo' },
    { key: 'importe', header: 'Importe', cell: (c) => <Money value={c.importe} />, sortValue: (c) => c.importe, align: 'right' },
    {
      key: 'vencimiento',
      header: 'Vencimiento',
      cell: (c) => formatDate(c.fechaVencimiento),
      sortValue: (c) => c.fechaVencimiento,
    },
    {
      key: 'estatus',
      header: 'Estatus',
      cell: (c) => (
        <span className="inline-flex flex-col gap-0.5">
          <StatusBadge status={estatusVisible(c.estatus, c.fechaVencimiento, hoy)} />
          {c.estatus === 'cancelada' && c.canceladaMotivo && (
            <span className="text-xs text-secondary-foreground">{c.canceladaMotivo}</span>
          )}
        </span>
      ),
      sortValue: (c) => estatusVisible(c.estatus, c.fechaVencimiento, hoy),
    },
    {
      key: 'pago',
      header: 'Pago',
      cell: (c) =>
        c.pago ? (
          <span className="text-sm">
            {formatDate(c.pago.fechaPago)} · {c.pago.metodo}
            {c.pago.referencia ? ` · ${c.pago.referencia}` : ''}
          </span>
        ) : (
          '—'
        ),
      hideBelow: 'md',
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      cell: (c) => (
        <div className="flex items-center justify-end gap-1">
          {c.estatus === 'pagado' && c.pago && (
            <Button
              variant="ghost"
              size="icon-sm"
              title="Recibo"
              aria-label={`Recibo de ${periodo(c)}`}
              onClick={() => setRecibo(c.pago!.id)}
            >
              <Receipt aria-hidden="true" />
            </Button>
          )}
          <RowActions items={itemsDe(c)} label={`Acciones de ${periodo(c)}`} />
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <SectionCard title="Mensualidad" description="Importe que se cobra cada mes por la póliza de soporte y uso de la app.">
        {acciones.guardarMensualidad ? (
          <MensualidadForm
            key={fraccionamiento.mensualidad}
            fraccionamiento={fraccionamiento}
            guardar={acciones.guardarMensualidad}
          />
        ) : (
          <div className="flex flex-wrap gap-x-10 gap-y-3">
            <div>
              <p className="text-xs text-secondary-foreground">Mensualidad</p>
              <p className="text-2xl font-semibold tabular-nums" aria-label="Mensualidad">
                <Money value={fraccionamiento.mensualidad} />
              </p>
            </div>
            <div>
              <p className="text-xs text-secondary-foreground">Día de vencimiento</p>
              <p className="text-2xl font-semibold tabular-nums">{fraccionamiento.diaVencimiento}</p>
            </div>
          </div>
        )}
      </SectionCard>
      <SectionCard
        title="Cuotas"
        description={`Las mensualidades vencen el día ${fraccionamiento.diaVencimiento} de cada mes.`}
        flush
        action={
          <NuevaCuotaDialog
            fraccionamientoId={fid}
            mensualidad={fraccionamiento.mensualidad}
            periodo={{ anio: Number(hoy.slice(0, 4)), mes: Number(hoy.slice(5, 7)) }}
            crear={acciones.crearCuota}
          />
        }
      >
        <DataTable
          columns={columnas}
          rows={cuotas}
          getRowKey={(c) => c.id}
          entityLabel="cuotas"
          emptyTitle="Sin cuotas"
          emptyDescription="Genera las cuotas del mes desde la pantalla de cobranza."
          variante="tarjeta"
        />
      </SectionCard>
      <PagosExtraSection
        fraccionamientoId={fid}
        pagos={pagosExtra}
        metodos={metodos}
        hoy={hoy}
        acciones={acciones.pagosExtra}
      />
      {dialogo?.tipo === 'pago' && (
        <RegistrarPagoDialog
          cuota={dialogo.cuota}
          metodos={metodos}
          hoy={hoy}
          onClose={cerrar}
          registrar={(input) => acciones.registrarPago(fid, input)}
        />
      )}
      {recibo !== null && (
        <ReciboDialog
          pagoId={recibo}
          url={urlRecibo(recibo)}
          open
          onOpenChange={(v) => !v && setRecibo(null)}
        />
      )}
      {dialogo?.tipo === 'eliminar' && dialogo.cuota.pago && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && cerrar(false)}
          title="Eliminar pago"
          description={`Se eliminará el pago de ${periodo(dialogo.cuota)} y la cuota volverá a pendiente.`}
          confirmLabel="Eliminar pago"
          onConfirm={async () => {
            const pagoId = dialogo.cuota.pago!.id
            if (!acciones.eliminarPago) return
            if (await ejecutar(acciones.eliminarPago(fid, pagoId), MSG_PAGO_ELIMINADO)) cerrar(true)
          }}
        />
      )}
      {dialogo?.tipo === 'eliminarCuota' && acciones.eliminarCuota && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && cerrar(false)}
          title="Eliminar cuota"
          description={`Se eliminará por completo la cuota cancelada de ${periodo(dialogo.cuota)}; después podrás volver a crear ese mes.`}
          confirmLabel="Eliminar cuota"
          onConfirm={async () => {
            if (!acciones.eliminarCuota) return
            if (await ejecutar(acciones.eliminarCuota(fid, dialogo.cuota.id), MSG_CUOTA_ELIMINADA)) cerrar(true)
          }}
        />
      )}
      {dialogo?.tipo === 'cancelar' && (
        <CancelarDialog
          cuota={dialogo.cuota}
          onClose={cerrar}
          cancelar={(motivo) => acciones.cancelar(fid, dialogo.cuota.id, motivo)}
        />
      )}
    </div>
  )
}
