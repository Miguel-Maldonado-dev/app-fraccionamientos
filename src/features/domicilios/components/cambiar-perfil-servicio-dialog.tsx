'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ActionResult } from '@/lib/action-result'
import type { PerfilOpcion } from '@/features/catalogos/access-core'
import { cambiarPerfilServicio } from '../actions'
import { MSG_PERFIL_SERVICIO_ACTUALIZADO, MSG_SIN_PERFILES_SERVICIO } from '../messages'

const FORM_ID = 'perfil-servicio-form'

/** Cambia el perfil de acceso de una cuenta de servicio (mismo selector que al crearla). */
export function CambiarPerfilServicioDialog({
  domicilioId,
  perfiles,
  perfilActualNombre,
  cambiar = cambiarPerfilServicio,
}: {
  domicilioId: number
  /** Perfiles de acceso del panel del fraccionamiento; `null` o vacío si no hay panel o no respondió. */
  perfiles: PerfilOpcion[] | null
  perfilActualNombre: string | null
  /** Por defecto, la acción del fraccionamiento; la consola pasa la suya ligada al fraccionamiento. */
  cambiar?: (domicilioId: number, perfilId: string, perfilNombre: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const inicial = () => perfiles?.find((p) => p.nombre === perfilActualNombre)?.id ?? perfiles?.[0]?.id ?? ''
  const [perfilId, setPerfilId] = useState(inicial)

  if (!perfiles || perfiles.length === 0) {
    return (
      <Button variant="secondary" size="sm" disabled title={MSG_SIN_PERFILES_SERVICIO}>
        <KeyRound /> Cambiar perfil
      </Button>
    )
  }

  function handleOpenChange(next: boolean) {
    if (next) setPerfilId(inicial())
    setOpen(next)
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const perfil = perfiles?.find((p) => p.id === perfilId)
    if (!perfil) {
      toast.error('Elige un perfil de acceso')
      return
    }
    setSubmitting(true)
    try {
      const result = await cambiar(domicilioId, perfil.id, perfil.nombre)
      if (result.ok) {
        toast.success(MSG_PERFIL_SERVICIO_ACTUALIZADO)
        setOpen(false)
        router.refresh()
      } else {
        toast.error(result.error)
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <FormDialog
      title="Cambiar perfil de acceso"
      description="El perfil del panel con el que entran los medios y residentes de esta cuenta de servicio."
      trigger={
        <Button variant="secondary" size="sm">
          <KeyRound /> Cambiar perfil
        </Button>
      }
      open={open}
      onOpenChange={handleOpenChange}
      footer={
        <>
          <Button variant="secondary" type="button" disabled={submitting} onClick={() => handleOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            Guardar
          </Button>
        </>
      }
    >
      <form id={FORM_ID} noValidate className="grid gap-4" onSubmit={onSubmit}>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="perfil-servicio" className="text-xs font-medium">
            Perfil de acceso <span className="text-danger-foreground">*</span>
          </Label>
          <Select value={perfilId} onValueChange={setPerfilId}>
            <SelectTrigger id="perfil-servicio">
              <SelectValue placeholder="Selecciona un perfil" />
            </SelectTrigger>
            <SelectContent>
              {perfiles.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.nombre}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </form>
    </FormDialog>
  )
}
