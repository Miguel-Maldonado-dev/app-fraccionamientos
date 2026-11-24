import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { LimitesDomicilioForm } from './limites-domicilio-form'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const limites = { maxResidentes: 5, maxTarjetas: 5, maxControles: 2 }

describe('LimitesDomicilioForm', () => {
  it('muestra los valores actuales', () => {
    render(<LimitesDomicilioForm limites={limites} guardar={vi.fn()} />)
    expect(screen.getByLabelText('Residentes por domicilio')).toHaveValue(5)
    expect(screen.getByLabelText('Tarjetas por domicilio')).toHaveValue(5)
    expect(screen.getByLabelText('Controles por domicilio')).toHaveValue(2)
  })

  it.each(['0', '51', ''])('rechaza %j sin llamar a la acción', async (valor) => {
    const guardar = vi.fn()
    render(<LimitesDomicilioForm limites={limites} guardar={guardar} />)
    const input = screen.getByLabelText('Controles por domicilio')
    await userEvent.clear(input)
    if (valor) await userEvent.type(input, valor)
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(screen.getByText('Debe ser un número entre 1 y 50')).toBeInTheDocument()
    expect(guardar).not.toHaveBeenCalled()
  })

  it('guarda los tres topes', async () => {
    const guardar = vi.fn().mockResolvedValue({ ok: true, data: undefined })
    render(<LimitesDomicilioForm limites={limites} guardar={guardar} />)
    const input = screen.getByLabelText('Tarjetas por domicilio')
    await userEvent.clear(input)
    await userEvent.type(input, '8')
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(guardar).toHaveBeenCalledWith({ maxResidentes: 5, maxTarjetas: 8, maxControles: 2 })
  })
})
