'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'
import { MSG_DOMICILIO_CON_PAGOS, MSG_DOMICILIO_ELIMINADO } from '../messages'
import type { ResumenEliminar } from '../queries'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function textoResumen(r: ResumenEliminar): string {
  const partes = [
    plural(r.residentes, 'residente', 'residentes'),
    plural(r.cuotas, 'cuota', 'cuotas'),
    plural(r.tarjetas, 'tarjeta', 'tarjetas'),
    plural(r.controles, 'control', 'controles'),
  ]
  if (r.pin) partes.push('PIN')
  return `Se eliminarán: ${partes.join(', ')}.`
}

/**
 * Diálogo controlado para eliminar un domicilio desde el listado. Al abrirse carga el resumen; con pagos solo
 * avisa que no se puede. Para confirmar hay que escribir la dirección exacta.
 */
export function EliminarDomicilioDialog({
  open,
  onOpenChange,
  domicilioId,
  direccion,
  cargarResumen,
  eliminar,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  domicilioId: number
  direccion: string
  cargarResumen: (id: number) => Promise<ActionResult<ResumenEliminar | null>>
  eliminar: (id: number) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [texto, setTexto] = useState('')
  const [pending, setPending] = useState(false)
  // `null` = aún cargando; `{ resumen: null }` = no se pudo leer.
  const [datos, setDatos] = useState<{ resumen: ResumenEliminar | null } | null>(null)
  const resumen = datos?.resumen ?? null
  const cargando = open && datos === null

  useEffect(() => {
    if (!open) return
    let cancelado = false
    cargarResumen(domicilioId)
      .then((r) => {
        if (cancelado) return
        if (!r.ok) toast.error(r.error)
        setDatos({ resumen: r.ok ? r.data : null })
      })
      .catch(() => {
        if (cancelado) return
        toast.error('Ocurrió un error inesperado. Intenta de nuevo.')
        setDatos({ resumen: null })
      })
    return () => {
      cancelado = true
    }
  }, [open, domicilioId, cargarResumen])

  function cambiarAbierto(v: boolean) {
    if (!v) {
      setDatos(null)
      setTexto('')
    }
    onOpenChange(v)
  }

  async function confirmar() {
    setPending(true)
    try {
      const r = await eliminar(domicilioId)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(MSG_DOMICILIO_ELIMINADO)
      cambiarAbierto(false)
      router.refresh()
    } catch {
      toast.error('Ocurrió un error inesperado. Intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={cambiarAbierto}>
      <AlertDialogContent>
        <div className="flex items-start gap-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-danger-light text-danger">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>
          <AlertDialogHeader className="place-items-start text-left">
            <AlertDialogTitle>Eliminar domicilio</AlertDialogTitle>
            <AlertDialogDescription>
              {cargando
                ? 'Cargando...'
                : !resumen
                  ? 'No se pudo cargar la información del domicilio.'
                  : resumen.pagos
                    ? MSG_DOMICILIO_CON_PAGOS
                    : `${textoResumen(resumen)} Esta acción no se puede deshacer.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
        </div>
        {resumen && !resumen.pagos ? (
          <div className="space-y-2">
            <Label htmlFor="confirmar-direccion">
              Escribe <span className="font-semibold">{direccion}</span> para confirmar
            </Label>
            <Input
              id="confirmar-direccion"
              value={texto}
              autoComplete="off"
              onChange={(e) => setTexto(e.target.value)}
            />
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={pending}>
            {resumen?.pagos ? 'Cerrar' : 'Cancelar'}
          </AlertDialogCancel>
          {resumen && !resumen.pagos ? (
            <Button variant="destructive" loading={pending} disabled={texto !== direccion} onClick={confirmar}>
              Eliminar domicilio
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
