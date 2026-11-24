'use client'

import { Plus } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { FormDialog } from '@/components/form-dialog'
import { LabeledSelect } from '@/components/labeled-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'
import { formatMoney } from '@/lib/format'
import { MESES } from '@/lib/months'
import { MSG_CUOTA_CREADA } from '../messages'
import type { CrearCuotaInput } from '../schemas'
import { ejecutar } from './ejecutar'

/** Crea la cuota de un mes solo para este fraccionamiento; el importe siempre es su mensualidad. */
export function NuevaCuotaDialog({
  fraccionamientoId,
  mensualidad,
  periodo,
  crear,
}: {
  fraccionamientoId: number
  mensualidad: number
  periodo: { anio: number; mes: number }
  crear: (input: CrearCuotaInput) => Promise<ActionResult<{ cuotaId: number }>>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [anio, setAnio] = useState(String(periodo.anio))
  const [mes, setMes] = useState(String(periodo.mes))
  const [enviando, setEnviando] = useState(false)

  function cambiar(v: boolean) {
    if (v) {
      setAnio(String(periodo.anio))
      setMes(String(periodo.mes))
    }
    setOpen(v)
  }

  async function enviar() {
    setEnviando(true)
    const r = await ejecutar(
      crear({ fraccionamientoId, anio: Number(anio), mes: Number(mes) }),
      MSG_CUOTA_CREADA,
    )
    setEnviando(false)
    if (r) {
      setOpen(false)
      router.refresh()
    }
  }

  const sinMensualidad = !(mensualidad > 0)

  return (
    <FormDialog
      title="Nueva cuota"
      description="Crea la mensualidad de un mes para este fraccionamiento."
      open={open}
      onOpenChange={cambiar}
      size="sm"
      trigger={
        <Button size="sm">
          <Plus aria-hidden="true" />
          Nueva cuota
        </Button>
      }
      footer={
        <>
          <Button variant="secondary" type="button" disabled={enviando} onClick={() => cambiar(false)}>
            Cancelar
          </Button>
          <Button type="button" loading={enviando} disabled={sinMensualidad} onClick={enviar}>
            Crear cuota
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-2 gap-4">
        <LabeledSelect
          id="nc-mes"
          label="Mes"
          value={mes}
          onChange={(v) => v && setMes(v)}
          options={MESES.map((m, i) => ({ value: String(i + 1), label: m }))}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="nc-anio" className="text-xs font-medium text-muted-foreground">
            Año
          </Label>
          <Input id="nc-anio" type="number" inputMode="numeric" value={anio} onChange={(e) => setAnio(e.target.value)} />
        </div>
        <p className="col-span-2 text-sm">
          {sinMensualidad ? (
            <span className="text-danger-foreground">
              El fraccionamiento no tiene mensualidad: guárdala primero para poder crear cuotas.
            </span>
          ) : (
            <>
              Importe: <strong className="tabular-nums">{formatMoney(mensualidad)}</strong> (mensualidad)
            </>
          )}
        </p>
      </div>
    </FormDialog>
  )
}
