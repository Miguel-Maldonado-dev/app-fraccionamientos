'use client'

import { useState, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export function ConfirmDialog({
  title,
  description,
  confirmLabel = 'Confirmar',
  trigger,
  onConfirm,
  tone = 'danger',
  open: openControlado,
  onOpenChange,
}: {
  title: string
  description: string
  confirmLabel?: string
  /** Sin `trigger`, el diálogo se controla con `open` / `onOpenChange` (p. ej. desde un menú de fila). */
  trigger?: ReactNode
  onConfirm: () => Promise<void> | void
  tone?: 'danger' | 'default'
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const [openInterno, setOpenInterno] = useState(false)
  const open = openControlado ?? openInterno
  const setOpen = (v: boolean) => {
    setOpenInterno(v)
    onOpenChange?.(v)
  }
  const [pending, setPending] = useState(false)

  async function handleConfirm() {
    setPending(true)
    try {
      await onConfirm()
      setOpen(false)
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Ocurrió un error inesperado. Intenta de nuevo.',
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      {trigger ? <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger> : null}
      <AlertDialogContent>
        <div className="flex items-start gap-4">
          <div
            className={cn(
              'flex size-10 shrink-0 items-center justify-center rounded-full',
              tone === 'danger' ? 'bg-danger-light text-danger' : 'bg-primary-light text-primary',
            )}
          >
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>
          <AlertDialogHeader className="place-items-start text-left">
            <AlertDialogTitle>{title}</AlertDialogTitle>
            <AlertDialogDescription>{description}</AlertDialogDescription>
          </AlertDialogHeader>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel variant="secondary" disabled={pending}>
            Cancelar
          </AlertDialogCancel>
          <Button
            variant={tone === 'danger' ? 'destructive' : 'default'}
            loading={pending}
            onClick={handleConfirm}
          >
            {confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
