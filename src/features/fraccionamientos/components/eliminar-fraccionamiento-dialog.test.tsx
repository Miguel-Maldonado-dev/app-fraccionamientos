import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import type { ActionResult } from '@/lib/action-result'
import { EliminarFraccionamientoDialog } from './eliminar-fraccionamiento-dialog'

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

const resumen = {
  nombre: 'Lago Norte',
  activo: false,
  domicilios: 3,
  residentes: 5,
  tarjetas: 1,
  controles: 2,
  cuotas: 10,
  pagos: 4,
  movimientos: 6,
  cuentas: 1,
}

beforeEach(() => vi.clearAllMocks())

function montar(r = resumen) {
  const cargarResumen = vi.fn().mockResolvedValue({ ok: true, data: r })
  const eliminar = vi.fn().mockResolvedValue({ ok: true, data: { cuentasSinBorrar: 0 } }) as unknown as (
    id: number,
  ) => Promise<ActionResult<{ cuentasSinBorrar: number }>>
  render(
    <EliminarFraccionamientoDialog
      open
      onOpenChange={vi.fn()}
      fraccionamientoId={7}
      nombre="Lago Norte"
      cargarResumen={cargarResumen}
      eliminar={eliminar}
    />,
  )
  return { cargarResumen, eliminar }
}

describe('EliminarFraccionamientoDialog', () => {
  it('muestra el resumen completo', async () => {
    const { cargarResumen } = montar()
    expect(
      await screen.findByText(
        'Se eliminarán: 3 domicilios, 5 residentes, 1 tarjeta, 2 controles, 10 cuotas, 4 pagos, 6 movimientos, 1 cuenta de usuario. Esta acción no se puede deshacer.',
      ),
    ).toBeInTheDocument()
    expect(cargarResumen).toHaveBeenCalledWith(7)
  })

  it('activo: pide desactivarlo y no ofrece eliminar', async () => {
    montar({ ...resumen, activo: true })
    expect(await screen.findByText('Desactiva el fraccionamiento antes de eliminarlo.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Eliminar fraccionamiento' })).not.toBeInTheDocument()
  })

  it('exige el nombre exacto, elimina y regresa a la lista', async () => {
    const user = userEvent.setup()
    const { eliminar } = montar()
    const campo = await screen.findByLabelText(/para confirmar/)
    const boton = screen.getByRole('button', { name: 'Eliminar fraccionamiento' })
    await user.type(campo, 'lago norte')
    expect(boton).toBeDisabled()
    await user.clear(campo)
    await user.type(campo, 'Lago Norte')
    await user.click(boton)
    expect(eliminar).toHaveBeenCalledWith(7)
    expect(toast.success).toHaveBeenCalledWith('Fraccionamiento eliminado')
    expect(push).toHaveBeenCalledWith('/admin/fraccionamientos')
  })
})
