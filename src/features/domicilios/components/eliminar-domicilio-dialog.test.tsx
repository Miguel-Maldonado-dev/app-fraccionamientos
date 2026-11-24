import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import type { ActionResult } from '@/lib/action-result'
import { EliminarDomicilioDialog } from './eliminar-domicilio-dialog'

const { refresh } = vi.hoisted(() => ({ refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const resumen = { residentes: 2, cuotas: 1, tarjetas: 0, controles: 1, pin: true, pagos: false }

beforeEach(() => vi.clearAllMocks())

function montar(opts: { resumen?: typeof resumen; eliminar?: ReturnType<typeof vi.fn>; direccion?: string } = {}) {
  const cargarResumen = vi.fn().mockResolvedValue({ ok: true, data: opts.resumen ?? resumen })
  const eliminar = (opts.eliminar ?? vi.fn().mockResolvedValue({ ok: true, data: undefined })) as (id: number) => Promise<ActionResult>
  const onOpenChange = vi.fn()
  render(
    <EliminarDomicilioDialog
      open
      onOpenChange={onOpenChange}
      domicilioId={5}
      direccion={opts.direccion ?? 'LAGO 1'}
      cargarResumen={cargarResumen}
      eliminar={eliminar}
    />,
  )
  return { cargarResumen, eliminar, onOpenChange }
}

describe('EliminarDomicilioDialog', () => {
  it('al abrir carga el resumen y lo muestra', async () => {
    const { cargarResumen } = montar()
    expect(screen.getByText('Cargando...')).toBeInTheDocument()
    expect(await screen.findByText(/Se eliminarán: 2 residentes, 1 cuota, 0 tarjetas, 1 control, PIN\./)).toBeInTheDocument()
    expect(cargarResumen).toHaveBeenCalledWith(5)
  })

  it('con pagos muestra el aviso y no ofrece eliminar', async () => {
    montar({ resumen: { ...resumen, pagos: true } })
    expect(
      await screen.findByText('Este domicilio tiene pagos registrados y no se puede eliminar.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar domicilio' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/para confirmar/)).not.toBeInTheDocument()
  })

  it('exige la dirección exacta, elimina, cierra y refresca el listado', async () => {
    const user = userEvent.setup()
    const { eliminar, onOpenChange } = montar()
    const campo = await screen.findByLabelText(/para confirmar/)
    const confirmar = screen.getByRole('button', { name: 'Eliminar domicilio' })
    expect(confirmar).toBeDisabled()
    await user.type(campo, 'lago 1')
    expect(confirmar).toBeDisabled()
    await user.clear(campo)
    await user.type(campo, 'LAGO 1')
    expect(confirmar).toBeEnabled()
    await user.click(confirmar)
    await waitFor(() => expect(refresh).toHaveBeenCalled())
    expect(eliminar).toHaveBeenCalledWith(5)
    expect(toast.success).toHaveBeenCalledWith('Domicilio eliminado')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('muestra el error sin cerrar ni refrescar', async () => {
    const user = userEvent.setup()
    const eliminar = vi.fn().mockResolvedValue({ ok: false, error: 'Falló' })
    const { onOpenChange } = montar({ eliminar, direccion: 'X' })
    await user.type(await screen.findByLabelText(/para confirmar/), 'X')
    await user.click(screen.getByRole('button', { name: 'Eliminar domicilio' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Falló'))
    expect(refresh).not.toHaveBeenCalled()
    expect(onOpenChange).not.toHaveBeenCalled()
  })
})
