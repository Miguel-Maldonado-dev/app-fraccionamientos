import { describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SalidasVigilanciaConfig } from './vigilancia-config'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const salidas = [
  { id: 's-1', panelId: 'p', panelCodigo: 'P1', salida: 0 as const, alias: 'Pluma' },
  { id: 's-2', panelId: 'p', panelCodigo: 'P1', salida: 1 as const, alias: 'Peatonal' },
]

describe('SalidasVigilanciaConfig', () => {
  test('seleccionar todas y guardar envía las salidas con su nombre', async () => {
    const guardar = vi.fn().mockResolvedValue({ ok: true, data: undefined })
    const user = userEvent.setup()
    render(<SalidasVigilanciaConfig salidas={salidas} habilitadas={[{ salidaId: 's-2', nombre: 'Peatonal sur' }]} guardar={guardar} />)
    expect(screen.getByLabelText('Nombre de P1 · Pluma')).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Seleccionar todas' }))
    const nombre = screen.getByLabelText('Nombre de P1 · Pluma')
    await user.clear(nombre)
    await user.type(nombre, 'Pluma visitas')
    await user.click(screen.getByRole('button', { name: 'Guardar salidas' }))
    await waitFor(() =>
      expect(guardar).toHaveBeenCalledWith([
        { salidaId: 's-2', nombre: 'Peatonal sur' },
        { salidaId: 's-1', nombre: 'Pluma visitas' },
      ]),
    )
  })

  test('access-core sin respuesta', () => {
    render(<SalidasVigilanciaConfig salidas={null} habilitadas={[]} guardar={vi.fn()} />)
    expect(screen.getByText('No se pudo consultar access-core.')).toBeInTheDocument()
  })
})
