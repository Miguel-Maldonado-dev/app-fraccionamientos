'use client'

import { KeyRound, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { RestablecerPasswordDialog } from '@/components/restablecer-password-dialog'
import { Button } from '@/components/ui/button'
import type { ActionResult } from '@/lib/action-result'
import type { Views } from '@/lib/supabase/types'
import { actualizarUsuario, cambiarEstadoUsuario, restablecerPasswordUsuario } from '../actions'
import { MSG_PASSWORD_RESTABLECIDA, MSG_USUARIO_ACTIVADO, MSG_USUARIO_DESACTIVADO } from '../messages'
import { PASSWORD_MIN_USUARIO, type EditarUsuarioInput } from '../schemas'
import { EditUserDialog } from './edit-user-dialog'

export function UsuarioActions({
  usuario,
  currentUserId,
  cambiarEstado: accion = cambiarEstadoUsuario,
  actualizar = actualizarUsuario,
  restablecerPassword = restablecerPasswordUsuario,
}: {
  usuario: Views<'users_info'>
  currentUserId: string
  cambiarEstado?: (id: string, activo: boolean) => Promise<ActionResult>
  actualizar?: (id: string, input: EditarUsuarioInput) => Promise<ActionResult>
  restablecerPassword?: (id: string, password: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [pending, setPending] = useState(false)
  const [restableciendo, setRestableciendo] = useState(false)
  const id = usuario.id!
  const esUsuarioActual = id === currentUserId

  async function cambiarEstado(isActive: boolean) {
    const result = await accion(id, isActive)
    if (!result.ok) throw new Error(result.error)
    toast.success(isActive ? MSG_USUARIO_ACTIVADO : MSG_USUARIO_DESACTIVADO)
    router.refresh()
  }

  async function activar() {
    setPending(true)
    try {
      await cambiarEstado(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Ocurrió un error inesperado. Intenta de nuevo.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex justify-end gap-1">
      <EditUserDialog
        usuario={usuario}
        esUsuarioActual={esUsuarioActual}
        actualizar={actualizar}
        trigger={
          <Button variant="ghost" size="icon-sm" aria-label="Editar usuario" title="Editar">
            <Pencil />
          </Button>
        }
      />
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Restablecer contraseña de ${usuario.user_name ?? 'usuario'}`}
        title="Restablecer contraseña"
        onClick={() => setRestableciendo(true)}
      >
        <KeyRound />
      </Button>
      {restableciendo && (
        <RestablecerPasswordDialog
          nombre={usuario.user_name ?? 'el usuario'}
          minimo={PASSWORD_MIN_USUARIO}
          mensajeExito={MSG_PASSWORD_RESTABLECIDA}
          restablecer={(password) => restablecerPassword(id, password)}
          onOpenChange={(v) => !v && setRestableciendo(false)}
        />
      )}
      {usuario.is_active && !esUsuarioActual && (
        <ConfirmDialog
          title="Desactivar Usuario"
          description="¿Deseas desactivar este usuario? Podrás reactivarlo después."
          confirmLabel="Desactivar"
          onConfirm={() => cambiarEstado(false)}
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label="Desactivar usuario" className="text-danger">
              <Trash2 />
            </Button>
          }
        />
      )}
      {!usuario.is_active && (
        <Button variant="ghost" size="icon-sm" aria-label="Activar usuario" disabled={pending} onClick={activar}>
          <RotateCcw />
        </Button>
      )}
    </div>
  )
}
