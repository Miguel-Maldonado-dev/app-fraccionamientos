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
import { ETIQUETA_ESTADO_STRIPE, type EstadoStripe, type OrigenCuenta } from '../cuentas'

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
  conectarExistente: () => Promise<ActionResult<{ url: string }>>
  generarInvitacion: () => Promise<ActionResult<{ url: string; expira: string }>>
  generarEnlace: () => Promise<ActionResult<{ url: string }>>
  actualizar: () => Promise<ActionResult<{ activa: boolean }>>
  desconectar: () => Promise<ActionResult<{ aviso?: string }>>
}

export type AccionesStripeAdmin = {
  conectarExistente: () => Promise<ActionResult<{ url: string }>>
  crearCuenta: () => Promise<ActionResult<{ url: string }>>
  actualizar?: () => Promise<ActionResult<{ activa: boolean }>>
}

const fechaVencimiento = (iso: string) =>
  new Intl.DateTimeFormat('es-MX', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(iso))

/**
 * Estado de la cuenta de Stripe y quién paga la comisión. Con `acciones` (consola) además conecta,
 * regenera el enlace de alta, actualiza el estado y desconecta; sin ellas (administrador) es solo lectura.
 */
export function PagosEnLineaPanel({
  estado,
  comisionACargo,
  guardarComision,
  acciones,
  accionesAdmin,
  origen = null,
  soloLectura = false,
}: {
  estado: EstadoStripe
  comisionACargo: ComisionACargo | null
  /** Sin ella (soporte en la consola) la comisión se muestra como texto. */
  guardarComision?: (valor: ComisionACargo) => Promise<ActionResult>
  acciones?: AccionesStripeConsola
  /** Administrador: conecta su cuenta o crea una nueva mientras no tenga cuenta. Sin desconectar. */
  accionesAdmin?: AccionesStripeAdmin
  origen?: OrigenCuenta | null
  /** Consola en solo lectura (soporte): solo el super admin conecta, desconecta y cambia la comisión. */
  soloLectura?: boolean
}) {
  const router = useRouter()
  const [enlace, setEnlace] = useState<string | null>(null)
  const [invitacion, setInvitacion] = useState<{ url: string; expira: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [comision, setComision] = useState<ComisionACargo>(comisionACargo ?? 'fraccionamiento')

  async function ejecutar<T>(fn: () => Promise<ActionResult<T>>, exito?: string, aviso?: (d: T) => string | undefined): Promise<T | null> {
    setOcupado(true)
    try {
      const r = await fn()
      if (!r.ok) {
        toast.error(r.error)
        return null
      }
      const av = aviso?.(r.data)
      if (av) toast.warning(av)
      else if (exito) toast.success(exito)
      router.refresh()
      return r.data
    } catch (e) {
      // Una acción que falla en el servidor (o que no existe en el despliegue) rechaza la promesa: sin esto no se ve nada.
      console.error(e)
      toast.error('No se pudo completar la acción. Recarga la página e intenta de nuevo.')
      return null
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
  const vinculada = origen === 'vinculada'

  /** Lleva al navegador a Stripe (OAuth o alta). */
  async function irA(fn: () => Promise<ActionResult<{ url: string }>>) {
    const r = await ejecutar(fn)
    if (r) window.location.assign(r.url)
  }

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
      {!acciones && !accionesAdmin && !soloLectura && estado !== 'activa' && (
        <p className="text-sm text-muted-foreground">
          {estado === 'sin_conectar'
            ? 'El pago en línea aún no está disponible. Solicita la conexión de Stripe a WEADMI.'
            : 'Completa el alta en Stripe con el enlace que te compartió WEADMI.'}
        </p>
      )}

      {acciones && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {!conectada && (
              <>
                <Button
                  disabled={ocupado}
                  onClick={async () => {
                    const r = await ejecutar(acciones.generarEnlace)
                    if (r) setEnlace(r.url)
                  }}
                >
                  Crear cuenta nueva
                </Button>
                <Button variant="secondary" disabled={ocupado} onClick={() => irA(acciones.conectarExistente)}>
                  Conectar cuenta existente
                </Button>
                <Button
                  variant="secondary"
                  disabled={ocupado}
                  onClick={async () => {
                    const r = await ejecutar(acciones.generarInvitacion)
                    if (r) setInvitacion(r)
                  }}
                >
                  Enlace para el dueño de la cuenta
                </Button>
              </>
            )}
            {estado === 'pendiente' && !vinculada && (
              <Button
                disabled={ocupado}
                onClick={async () => {
                  const r = await ejecutar(acciones.generarEnlace)
                  if (r) setEnlace(r.url)
                }}
              >
                Generar enlace de alta
              </Button>
            )}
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
                  const r = await ejecutar(acciones.desconectar, 'Se desconectó Stripe.', (d) => d?.aviso)
                  if (r !== null) setEnlace(null)
                }}
              />
            )}
          </div>
          {invitacion && !conectada && (
            <div className="space-y-2 rounded-md border p-3">
              <p className="text-xs text-muted-foreground">
                Comparte este enlace con el dueño de la cuenta de Stripe. Reemplaza al anterior y es de un solo uso.
              </p>
              <p className="break-all font-mono text-xs" data-testid="enlace-invitacion">
                {invitacion.url}
              </p>
              <p className="text-xs text-muted-foreground" data-testid="vencimiento-invitacion">
                Vence el {fechaVencimiento(invitacion.expira)}
              </p>
              <CopyButton value={invitacion.url} />
            </div>
          )}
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

      {accionesAdmin && estado === 'activa' && (
        <p className="text-sm text-emerald-800 dark:text-emerald-300" data-testid="stripe-activa-admin">
          Tu cuenta de Stripe está activa: los residentes ya pueden pagar en línea con tarjeta.
        </p>
      )}
      {accionesAdmin && estado === 'pendiente' && (
        <p className="text-sm text-muted-foreground">
          {vinculada
            ? 'La cuenta de Stripe aún no puede cobrar. Revisa los pendientes en tu dashboard de Stripe.'
            : 'Termina el alta en Stripe para empezar a recibir pagos en línea.'}
        </p>
      )}
      {accionesAdmin && estado !== 'activa' && (
        <div className="flex flex-wrap gap-2">
          {estado === 'sin_conectar' && (
            <>
              <Button disabled={ocupado} onClick={() => irA(accionesAdmin.conectarExistente)}>
                Conectar mi cuenta de Stripe
              </Button>
              <Button variant="secondary" disabled={ocupado} onClick={() => irA(accionesAdmin.crearCuenta)}>
                Crear cuenta nueva
              </Button>
            </>
          )}
          {estado === 'pendiente' && !vinculada && (
            <Button disabled={ocupado} onClick={() => irA(accionesAdmin.crearCuenta)}>
              Continuar alta
            </Button>
          )}
          {estado === 'pendiente' && accionesAdmin.actualizar && (
            <Button
              variant="secondary"
              disabled={ocupado}
              onClick={() =>
                ejecutar(accionesAdmin.actualizar!).then((r) => {
                  if (r) toast.success(r.activa ? 'La cuenta está activa.' : 'La cuenta aún no puede cobrar.')
                })
              }
            >
              Actualizar estado
            </Button>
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
