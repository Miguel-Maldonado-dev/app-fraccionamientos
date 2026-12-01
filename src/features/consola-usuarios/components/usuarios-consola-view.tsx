'use client'

import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound, Pencil, Plus, Power, PowerOff } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { DataTable, type Column } from '@/components/data-table'
import { FormDialog } from '@/components/form-dialog'
import { PasswordInput } from '@/components/password-input'
import { RestablecerPasswordDialog } from '@/components/restablecer-password-dialog'
import { PersonCell } from '@/components/person-cell'
import { StatusBadge } from '@/components/status-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ActionResult } from '@/lib/action-result'
import { ROL_LABEL, ROLES_PLATAFORMA } from '@/lib/constants'
import { MSG_PASSWORD_CONSOLA_RESTABLECIDA, MSG_USUARIO_CONSOLA_ACTUALIZADO, MSG_USUARIO_CONSOLA_CREADO } from '../messages'
import type { UsuarioConsola } from '../queries'
import {
  editarUsuarioConsolaSchema,
  nuevoUsuarioConsolaSchema,
  PASSWORD_MIN_CONSOLA,
  type EditarUsuarioConsolaInput,
  type NuevoUsuarioConsolaInput,
} from '../schemas'

export type AccionesUsuariosConsola = {
  crear: (input: NuevoUsuarioConsolaInput) => Promise<ActionResult>
  actualizar: (id: string, input: EditarUsuarioConsolaInput) => Promise<ActionResult>
  cambiarEstado: (id: string, activo: boolean) => Promise<ActionResult>
  restablecerPassword: (id: string, password: string) => Promise<ActionResult>
}

const DESCRIPCION_ROL: Record<(typeof ROLES_PLATAFORMA)[number], string> = {
  super_admin: 'Todo, incluida la administración de los usuarios de la consola.',
  soporte: 'Lo mismo que el super admin, excepto administrar a los usuarios de la consola y la cobranza.',
  cobranza: 'Solo la cobranza de la plataforma: mensualidades, pagos y recibos de los fraccionamientos.',
}

async function ejecutar(promesa: Promise<ActionResult>, exito: string, alTerminar: () => void) {
  try {
    const r = await promesa
    if (!r.ok) {
      toast.error(r.error)
      return false
    }
    toast.success(exito)
    alTerminar()
    return true
  } catch {
    toast.error('Ocurrió un error inesperado. Intenta de nuevo.')
    return false
  }
}

function NuevoUsuarioDialog({ crear }: { crear: AccionesUsuariosConsola['crear'] }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const vacio: NuevoUsuarioConsolaInput = { nombre: '', email: '', password: '', rol: 'soporte' }
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<NuevoUsuarioConsolaInput>({ resolver: zodResolver(nuevoUsuarioConsolaSchema), defaultValues: vacio })
  const cambiar = (v: boolean) => {
    if (v) reset(vacio)
    setOpen(v)
  }
  return (
    <FormDialog
      title="Nuevo usuario de consola"
      description="Tendrá acceso a la consola de la plataforma."
      open={open}
      onOpenChange={cambiar}
      trigger={
        <Button>
          <Plus aria-hidden="true" />
          Nuevo usuario
        </Button>
      }
      footer={
        <>
          <Button variant="secondary" type="button" disabled={isSubmitting} onClick={() => cambiar(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="usuario-consola-form" loading={isSubmitting}>
            Crear usuario
          </Button>
        </>
      }
    >
      <form
        id="usuario-consola-form"
        noValidate
        className="grid gap-4"
        onSubmit={handleSubmit((v) => ejecutar(crear(v), MSG_USUARIO_CONSOLA_CREADO, () => (setOpen(false), router.refresh())))}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uc-nombre" className="text-xs font-medium">
            Nombre
          </Label>
          <Input id="uc-nombre" {...register('nombre')} />
          {errors.nombre && <p className="text-xs text-danger-foreground">{errors.nombre.message}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uc-email" className="text-xs font-medium">
            Email
          </Label>
          <Input id="uc-email" type="email" autoComplete="off" {...register('email')} />
          {errors.email && <p className="text-xs text-danger-foreground">{errors.email.message}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uc-rol" className="text-xs font-medium">
            Rol
          </Label>
          <Controller
            control={control}
            name="rol"
            render={({ field }) => (
              <>
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger id="uc-rol" className="w-full">
                    <SelectValue placeholder="Selecciona un rol" />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES_PLATAFORMA.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROL_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {field.value && <p className="text-xs text-secondary-foreground">{DESCRIPCION_ROL[field.value]}</p>}
              </>
            )}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uc-password" className="text-xs font-medium">
            Contraseña inicial
          </Label>
          <PasswordInput id="uc-password" autoComplete="new-password" {...register('password')} />
          {errors.password ? (
            <p className="text-xs text-danger-foreground">{errors.password.message}</p>
          ) : (
            <p className="text-xs text-secondary-foreground">Mínimo {PASSWORD_MIN_CONSOLA} caracteres.</p>
          )}
        </div>
      </form>
    </FormDialog>
  )
}

function EditarUsuarioDialog({
  usuario,
  esUsuarioActual,
  onOpenChange,
  actualizar,
}: {
  usuario: UsuarioConsola
  esUsuarioActual: boolean
  onOpenChange: (v: boolean) => void
  actualizar: AccionesUsuariosConsola['actualizar']
}) {
  const router = useRouter()
  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<EditarUsuarioConsolaInput>({
    resolver: zodResolver(editarUsuarioConsolaSchema),
    defaultValues: { nombre: usuario.nombre, rol: usuario.rol },
  })
  return (
    <FormDialog
      title="Editar usuario"
      description="Actualiza el nombre y el rol del usuario."
      open
      onOpenChange={(v) => !isSubmitting && onOpenChange(v)}
      footer={
        <>
          <Button variant="secondary" type="button" disabled={isSubmitting} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="submit" form="editar-usuario-consola-form" loading={isSubmitting}>
            Guardar
          </Button>
        </>
      }
    >
      <form
        id="editar-usuario-consola-form"
        noValidate
        className="grid gap-4"
        onSubmit={handleSubmit((v) =>
          ejecutar(actualizar(usuario.id, v), MSG_USUARIO_CONSOLA_ACTUALIZADO, () => (onOpenChange(false), router.refresh())),
        )}
      >
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uce-email" className="text-xs font-medium">
            Email
          </Label>
          <Input id="uce-email" value={usuario.email} readOnly disabled />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uce-nombre" className="text-xs font-medium">
            Nombre
          </Label>
          <Input id="uce-nombre" {...register('nombre')} />
          {errors.nombre && <p className="text-xs text-danger-foreground">{errors.nombre.message}</p>}
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="uce-rol" className="text-xs font-medium">
            Rol
          </Label>
          <Controller
            control={control}
            name="rol"
            render={({ field }) => (
              <>
                <Select value={field.value} onValueChange={field.onChange} disabled={esUsuarioActual}>
                  <SelectTrigger id="uce-rol" className="w-full">
                    <SelectValue placeholder="Selecciona un rol" />
                  </SelectTrigger>
                  <SelectContent>
                    {ROLES_PLATAFORMA.map((r) => (
                      <SelectItem key={r} value={r}>
                        {ROL_LABEL[r]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {esUsuarioActual ? (
                  <p className="text-xs text-secondary-foreground">No puedes cambiar tu propio rol.</p>
                ) : (
                  field.value && <p className="text-xs text-secondary-foreground">{DESCRIPCION_ROL[field.value]}</p>
                )}
              </>
            )}
          />
        </div>
      </form>
    </FormDialog>
  )
}

/** Usuarios de la consola: alta, editar, activar/desactivar y restablecer contraseña (solo super admin). */
export function UsuariosConsolaView({
  rows,
  usuarioActualId,
  acciones,
}: {
  rows: UsuarioConsola[]
  usuarioActualId: string
  acciones: AccionesUsuariosConsola
}) {
  const router = useRouter()
  const [restablecerA, setRestablecerA] = useState<UsuarioConsola | null>(null)
  const [editarA, setEditarA] = useState<UsuarioConsola | null>(null)

  const columnas: Column<UsuarioConsola>[] = [
    {
      key: 'nombre',
      header: 'Nombre',
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          <PersonCell name={r.nombre} />
          {r.id === usuarioActualId && <span className="text-xs text-secondary-foreground">(tú)</span>}
        </span>
      ),
      sortValue: (r) => r.nombre,
    },
    { key: 'email', header: 'Email', cell: (r) => r.email, sortValue: (r) => r.email, hideBelow: 'md' },
    {
      key: 'rol',
      header: 'Rol',
      cell: (r) => <Badge variant={r.rol === 'super_admin' ? 'primary' : r.rol === 'cobranza' ? 'success' : 'info'}>{ROL_LABEL[r.rol]}</Badge>,
      sortValue: (r) => ROL_LABEL[r.rol],
    },
    {
      key: 'estado',
      header: 'Estado',
      cell: (r) => <StatusBadge status={r.activo ? 'Activo' : 'Inactivo'} />,
      sortValue: (r) => (r.activo ? 'Activo' : 'Inactivo'),
    },
    {
      key: 'acciones',
      header: 'Acciones',
      align: 'right',
      cell: (r) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Editar a ${r.nombre}`}
            title="Editar"
            onClick={() => setEditarA(r)}
          >
            <Pencil aria-hidden="true" />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Restablecer contraseña de ${r.nombre}`}
            title="Restablecer contraseña"
            onClick={() => setRestablecerA(r)}
          >
            <KeyRound aria-hidden="true" />
          </Button>
          {r.id !== usuarioActualId && (
            <ConfirmDialog
              title={r.activo ? 'Desactivar usuario' : 'Activar usuario'}
              description={
                r.activo ? `${r.nombre} ya no podrá entrar a la consola.` : `${r.nombre} podrá volver a entrar a la consola.`
              }
              confirmLabel={r.activo ? 'Desactivar' : 'Activar'}
              tone={r.activo ? 'danger' : 'default'}
              trigger={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`${r.activo ? 'Desactivar' : 'Activar'} a ${r.nombre}`}
                  title={r.activo ? 'Desactivar' : 'Activar'}
                >
                  {r.activo ? <PowerOff aria-hidden="true" /> : <Power aria-hidden="true" />}
                </Button>
              }
              onConfirm={async () => {
                await ejecutar(acciones.cambiarEstado(r.id, !r.activo), r.activo ? 'Usuario desactivado' : 'Usuario activado', () =>
                  router.refresh(),
                )
              }}
            />
          )}
        </div>
      ),
    },
  ]

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <NuevoUsuarioDialog crear={acciones.crear} />
      </div>
      <Card className="p-0">
        <DataTable
          columns={columnas}
          rows={rows}
          getRowKey={(r) => r.id}
          entityLabel="usuarios"
          emptyTitle="Sin usuarios"
          emptyDescription="Crea el primer usuario de la consola."
        />
      </Card>
      {editarA && (
        <EditarUsuarioDialog
          usuario={editarA}
          esUsuarioActual={editarA.id === usuarioActualId}
          onOpenChange={(v) => !v && setEditarA(null)}
          actualizar={acciones.actualizar}
        />
      )}
      {restablecerA && (
        <RestablecerPasswordDialog
          nombre={restablecerA.nombre}
          minimo={PASSWORD_MIN_CONSOLA}
          mensajeExito={MSG_PASSWORD_CONSOLA_RESTABLECIDA}
          restablecer={(password) => acciones.restablecerPassword(restablecerA.id, password)}
          onOpenChange={(v) => !v && setRestablecerA(null)}
        />
      )}
    </div>
  )
}
