'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { ConciergeBell } from 'lucide-react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ActionResult } from '@/lib/action-result'
import type { PerfilOpcion } from '@/features/catalogos/access-core'
import { crearCuentaServicio } from '../actions'
import { MSG_CUENTA_SERVICIO_CREADA, MSG_SIN_PERFILES_SERVICIO } from '../messages'
import { cuentaServicioSchema, type CuentaServicioInput } from '../schemas'

const FORM_ID = 'cuenta-servicio-form'

type Formulario = { nombre: string; perfilId: string }

export function CrearCuentaServicioDialog({
  perfiles,
  crear = crearCuentaServicio,
}: {
  /** Perfiles de acceso del panel del fraccionamiento; `null` o vacío si no hay panel configurado. */
  perfiles: PerfilOpcion[] | null
  /** Por defecto, la acción del fraccionamiento; la consola pasa la suya ligada al fraccionamiento. */
  crear?: (input: CuentaServicioInput) => Promise<ActionResult<{ id: number }>>
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const { register, control, handleSubmit, formState: { errors } } = useForm<Formulario>({
    defaultValues: { nombre: '', perfilId: '' },
  })

  if (!perfiles || perfiles.length === 0) {
    return (
      <div className="flex flex-col items-end gap-1">
        <Button disabled>
          <ConciergeBell /> Crear cuenta de servicio
        </Button>
        <p className="text-xs text-muted-foreground">{MSG_SIN_PERFILES_SERVICIO}</p>
      </div>
    )
  }

  async function onSubmit(valores: Formulario) {
    const perfil = perfiles?.find((p) => p.id === valores.perfilId)
    const parsed = cuentaServicioSchema.safeParse({
      nombre: valores.nombre,
      perfilId: valores.perfilId,
      perfilNombre: perfil?.nombre ?? '',
    })
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message)
      return
    }
    setSubmitting(true)
    try {
      const result = await crear({ nombre: valores.nombre, perfilId: valores.perfilId, perfilNombre: perfil!.nombre })
      if (result.ok) {
        toast.success(MSG_CUENTA_SERVICIO_CREADA)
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
      title="Crear cuenta de servicio"
      description="Cuenta para servicios (basura, gas, personal) con medios de acceso y residentes, sin cuota ni cobranza."
      trigger={
        <Button>
          <ConciergeBell /> Crear cuenta de servicio
        </Button>
      }
      open={open}
      onOpenChange={setOpen}
      footer={
        <>
          <Button variant="secondary" type="button" disabled={submitting} onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="submit" form={FORM_ID} loading={submitting}>
            Guardar
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="grid gap-4"
        onSubmit={handleSubmit(onSubmit, () => toast.error('Por favor, ingresa todos los datos obligatorios. (*)'))}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="nombre-cuenta" className="text-xs font-medium">
            Nombre <span className="text-danger-foreground">*</span>
          </Label>
          <Input
            id="nombre-cuenta"
            maxLength={120}
            {...register('nombre', { validate: (v) => v.trim().length > 0 || 'El nombre es obligatorio' })}
          />
          {errors.nombre && <p className="text-xs text-danger-foreground">{errors.nombre.message}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="perfil-cuenta" className="text-xs font-medium">
            Perfil de acceso <span className="text-danger-foreground">*</span>
          </Label>
          <Controller
            control={control}
            name="perfilId"
            rules={{ required: 'Elige un perfil de acceso' }}
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="perfil-cuenta">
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
            )}
          />
          {errors.perfilId && <p className="text-xs text-danger-foreground">{errors.perfilId.message}</p>}
        </div>
      </form>
    </FormDialog>
  )
}
