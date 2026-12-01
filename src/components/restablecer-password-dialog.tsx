'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { FormDialog } from '@/components/form-dialog'
import { PasswordInput } from '@/components/password-input'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'

/** Diálogo para definir una nueva contraseña a un usuario (consola y administración del fraccionamiento). */
export function RestablecerPasswordDialog({
  nombre,
  minimo,
  restablecer,
  onOpenChange,
  mensajeExito = 'Contraseña restablecida',
}: {
  nombre: string
  minimo: number
  restablecer: (password: string) => Promise<ActionResult>
  onOpenChange: (abierto: boolean) => void
  mensajeExito?: string
}) {
  const [password, setPassword] = useState('')
  const [enviando, setEnviando] = useState(false)
  const corta = password.length < minimo

  async function guardar() {
    setEnviando(true)
    try {
      const r = await restablecer(password)
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success(mensajeExito)
      onOpenChange(false)
    } catch {
      toast.error('Ocurrió un error inesperado. Intenta de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <FormDialog
      title="Restablecer contraseña"
      description={`Define una nueva contraseña para ${nombre}.`}
      open
      onOpenChange={(v) => !enviando && onOpenChange(v)}
      footer={
        <>
          <Button variant="secondary" type="button" disabled={enviando} onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" loading={enviando} disabled={corta} onClick={guardar}>
            Guardar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="restablecer-password" className="text-xs font-medium">
          Nueva contraseña
        </Label>
        <PasswordInput
          id="restablecer-password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <p className="text-xs text-secondary-foreground">Mínimo {minimo} caracteres.</p>
      </div>
    </FormDialog>
  )
}
