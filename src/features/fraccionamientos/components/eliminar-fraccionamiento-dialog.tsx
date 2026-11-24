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
import type { ResumenEliminarFraccionamiento } from '../eliminar-actions'
import { MSG_FRACCIONAMIENTO_ACTIVO, MSG_FRACCIONAMIENTO_ELIMINADO } from '../messages'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export function textoResumenFraccionamiento(r: ResumenEliminarFraccionamiento): string {
  const partes = [
    plural(r.domicilios, 'domicilio', 'domicilios'),
    plural(r.residentes, 'residente', 'residentes'),
    plural(r.tarjetas, 'tarjeta', 'tarjetas'),
    plural(r.controles, 'control', 'controles'),
    plural(r.cuotas, 'cuota', 'cuotas'),
    plural(r.pagos, 'pago', 'pagos'),
    plural(r.movimientos, 'movimiento', 'movimientos'),
    plural(r.cuentas, 'cuenta de usuario', 'cuentas de usuario'),
  ]
  return `Se eliminarán: ${partes.join(', ')}. Esta acción no se puede deshacer.`
}

/**
 * Diálogo controlado para eliminar un fraccionamiento. Carga el resumen al abrirse; si sigue activo solo
 * avisa. Para confirmar hay que escribir el nombre exacto.
 */
export function EliminarFraccionamientoDialog({
  open,
  onOpenChange,
  fraccionamientoId,
  nombre,
  cargarResumen,
  eliminar,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  fraccionamientoId: number
  nombre: string
  cargarResumen: (id: number) => Promise<ActionResult<ResumenEliminarFraccionamiento>>
  eliminar: (id: number) => Promise<ActionResult<{ cuentasSinBorrar: number }>>
}) {
  const router = useRouter()
  const [texto, setTexto] = useState('')
  const [pending, setPending] = useState(false)
  const [datos, setDatos] = useState<{ resumen: ResumenEliminarFraccionamiento | null } | null>(null)
  const resumen = datos?.resumen ?? null
  const cargando = open && datos === null
  const puedeEliminar = resumen !== null && !resumen.activo

  useEffect(() => {
    if (!open) return
    let cancelado = false
    cargarResumen(fraccionamientoId)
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
  }, [open, fraccionamientoId, cargarResumen])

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
      const r = await eliminar(fraccionamientoId)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(MSG_FRACCIONAMIENTO_ELIMINADO)
      if (r.data.cuentasSinBorrar > 0) {
        toast.warning(`${r.data.cuentasSinBorrar} cuentas de usuario no se pudieron borrar; quedan sin acceso.`)
      }
      cambiarAbierto(false)
      router.push('/admin/fraccionamientos')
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
            <AlertDialogTitle>Eliminar fraccionamiento</AlertDialogTitle>
            <AlertDialogDescription>
              {cargando
                ? 'Cargando...'
                : !resumen
                  ? 'No se pudo cargar la información del fraccionamiento.'
                  : resumen.activo
                    ? MSG_FRACCIONAMIENTO_ACTIVO
                    : textoResumenFraccionamiento(resumen)}
            </AlertDialogDescription>
          </AlertDialogHeader>
        </div>
        {puedeEliminar ? (
          <div className="space-y-2">
            <Label htmlFor="confirmar-nombre">
              Escribe <span className="font-semibold">{nombre}</span> para confirmar
            </Label>
            <Input id="confirmar-nombre" value={texto} autoComplete="off" onChange={(e) => setTexto(e.target.value)} />
          </div>
        ) : null}
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={pending}>
            {puedeEliminar ? 'Cancelar' : 'Cerrar'}
          </AlertDialogCancel>
          {puedeEliminar ? (
            <Button variant="destructive" loading={pending} disabled={texto.trim() !== nombre.trim()} onClick={confirmar}>
              Eliminar fraccionamiento
            </Button>
          ) : null}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
