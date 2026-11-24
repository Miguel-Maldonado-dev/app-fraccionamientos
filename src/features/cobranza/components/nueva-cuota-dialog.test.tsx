import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { NuevaCuotaDialog } from './nueva-cuota-dialog'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

describe('NuevaCuotaDialog', () => {
  it('muestra la mensualidad como importe fijo y crea sin importe', async () => {
    const crear = vi.fn().mockResolvedValue({ ok: true, data: { cuotaId: 1 } })
    render(<NuevaCuotaDialog fraccionamientoId={4} mensualidad={1750} periodo={{ anio: 2026, mes: 11 }} crear={crear} />)
    await userEvent.click(screen.getByRole('button', { name: /Nueva cuota/ }))
    expect(screen.getByText('$1,750.00')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Importe/)).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear cuota' }))
    expect(crear).toHaveBeenCalledWith({ fraccionamientoId: 4, anio: 2026, mes: 11 })
  })

  it('sin mensualidad deshabilita "Crear cuota" y explica por qué', async () => {
    render(<NuevaCuotaDialog fraccionamientoId={4} mensualidad={0} periodo={{ anio: 2026, mes: 11 }} crear={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /Nueva cuota/ }))
    expect(screen.getByRole('button', { name: 'Crear cuota' })).toBeDisabled()
    expect(screen.getByText(/no tiene mensualidad/)).toBeInTheDocument()
  })
})
