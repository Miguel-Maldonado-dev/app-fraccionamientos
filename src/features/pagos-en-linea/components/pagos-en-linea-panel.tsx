'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { CopyButton } from '@/components/copy-button'
import { LabeledSelect } from '@/components/labeled-select'
import { Button } from '@/components/ui/button'
import type { ActionResult } from '@/lib/action-result'
import type { ComisionACargo } from '../calculo'
import { ETIQUETA_ESTADO_STRIPE, type EstadoStripe } from '../cuentas'

const OPCIONES_COMISION = [
  { value: 'fraccionamiento', label: 'El fraccionamiento' },
  { value: 'residente', label: 'El residente' },
]

const TONO: Record<EstadoStripe, string> = {
  sin_conectar: 'bg-muted text-muted-foreground',
  pendiente: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  activa: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
}

export type AccionesStripeConsola = {
  generarEnlace: () => Promise<ActionResult<{ url: string }>>
  actualizar: () => Promise<ActionResult<{ activa: boolean }>>
  desconectar: () => Promise<ActionResult>
}

/**
 * Estado de la cuenta de Stripe y quién paga la comisión. Con `acciones` (consola) además conecta,
 * regenera el enlace de alta, actualiza el estado y desconecta; sin ellas (administrador) es solo lectura.
 */
export function PagosEnLineaPanel({
  estado,
  comisionACargo,
  guardarComision,
  acciones,
  soloLectura = false,
}: {
  estado: EstadoStripe
  comisionACargo: ComisionACargo | null
  /** Sin ella (soporte en la consola) la comisión se muestra como texto. */
  guardarComision?: (valor: ComisionACargo) => Promise<ActionResult>
  acciones?: AccionesStripeConsola
  /** Consola en solo lectura (soporte): solo el super admin conecta, desconecta y cambia la comisión. */
  soloLectura?: boolean
}) {
  const router = useRouter()
  const [enlace, setEnlace] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [comision, setComision] = useState<ComisionACargo>(comisionACargo ?? 'fraccionamiento')

  async function ejecutar<T>(fn: () => Promise<ActionResult<T>>, exito?: string): Promise<T | null> {
    setOcupado(true)
    try {
      const r = await fn()
      if (!r.ok) {
        toast.error(r.error)
        return null
      }
      if (exito) toast.success(exito)
      router.refresh()
      return r.data
    } finally {
      setOcupado(false)
    }
  }

  async function cambiarComision(v: string | null) {
    if (!guardarComision || (v !== 'fraccionamiento' && v !== 'residente')) return
    const previo = comision
    setComision(v)
    const r = await ejecutar(() => guardarComision(v), 'Se guardó quién paga la comisión.')
    if (r === null) setComision(previo)
  }

  const conectada = estado !== 'sin_conectar'

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">Estado:</span>
        <span data-testid="estado-stripe" className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${TONO[estado]}`}>
          {ETIQUETA_ESTADO_STRIPE[estado]}
        </span>
      </div>
      {soloLectura && (
        <p className="text-sm text-muted-foreground" data-testid="stripe-solo-lectura">
          Solo el super admin conecta o desconecta Stripe y cambia quién paga la comisión.
        </p>
      )}
      {!acciones && !soloLectura && estado !== 'activa' && (
        <p className="text-sm text-muted-foreground">
          {estado === 'sin_conectar'
            ? 'El pago en línea aún no está disponible. Solicita la conexión de Stripe a WEADMI.'
            : 'Completa el alta en Stripe con el enlace que te compartió WEADMI.'}
        </p>
      )}

      {acciones && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={ocupado}
              onClick={async () => {
                const r = await ejecutar(acciones.generarEnlace)
                if (r) setEnlace(r.url)
              }}
            >
              {conectada ? 'Generar enlace de alta' : 'Conectar Stripe'}
            </Button>
            {conectada && (
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() =>
                  ejecutar(acciones.actualizar).then((r) => {
                    if (r) toast.success(r.activa ? 'La cuenta está activa.' : 'La cuenta aún no puede cobrar.')
                  })
                }
              >
                Actualizar estado
              </Button>
            )}
            {conectada && (
              <ConfirmDialog
                title="Desconectar Stripe"
                description="Los residentes dejarán de poder pagar en línea. La cuenta de Stripe no se borra."
                confirmLabel="Desconectar"
                trigger={
                  <Button variant="secondary" disabled={ocupado}>
                    Desconectar
                  </Button>
                }
                onConfirm={async () => {
                  const r = await ejecutar(acciones.desconectar, 'Se desconectó Stripe.')
                  if (r !== null) setEnlace(null)
                }}
              />
            )}
          </div>
          {enlace && (
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-xs text-muted-foreground">
                Enlace de alta (caduca pronto y es de un solo uso). Ábrelo o cópialo para el administrador.
              </p>
              <p className="break-all font-mono text-xs" data-testid="enlace-alta">
                {enlace}
              </p>
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="secondary" size="sm">
                  <a href={enlace} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> Abrir
                  </a>
                </Button>
                <CopyButton value={enlace} />
              </div>
            </div>
          )}
        </div>
      )}

      {conectada && !guardarComision && (
        <p className="text-sm" data-testid="comision-texto">
          <span className="text-muted-foreground">Quién paga la comisión: </span>
          {OPCIONES_COMISION.find((o) => o.value === comision)?.label}
        </p>
      )}
      {conectada && guardarComision && (
        <div className="max-w-xs">
          <LabeledSelect
            id="comision-a-cargo"
            label="Quién paga la comisión"
            value={comision}
            onChange={cambiarComision}
            options={OPCIONES_COMISION}
          />
        </div>
      )}
    </div>
  )
}
