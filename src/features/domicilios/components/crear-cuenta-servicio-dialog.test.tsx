import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CrearCuentaServicioDialog } from './crear-cuenta-servicio-dialog'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('../actions', () => ({ crearCuentaServicio: vi.fn() }))

const MOTIVO = 'Configura el panel de acceso para crear cuentas de servicio'
const perfiles = [
  { id: '3f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f', nombre: 'Servicios' },
  { id: '4f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f', nombre: 'Staff' },
]

beforeEach(() => vi.clearAllMocks())

describe('CrearCuentaServicioDialog', () => {
  it.each([[null], [[]]])('sin perfiles (%j) el botón está deshabilitado y explica el motivo', (p) => {
    render(<CrearCuentaServicioDialog perfiles={p as never} />)
    expect(screen.getByRole('button', { name: /Crear cuenta de servicio/ })).toBeDisabled()
    expect(screen.getByText(MOTIVO)).toBeInTheDocument()
  })

  it('con perfiles envía el nombre y el perfil elegido', async () => {
    const crear = vi.fn().mockResolvedValue({ ok: true, data: { id: 1 } })
    render(<CrearCuentaServicioDialog perfiles={perfiles} crear={crear} />)
    await userEvent.click(screen.getByRole('button', { name: /Crear cuenta de servicio/ }))
    await userEvent.type(screen.getByLabelText(/Nombre/), 'Basura')
    await userEvent.click(screen.getByRole('combobox'))
    await userEvent.click(screen.getByRole('option', { name: 'Staff' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() =>
      expect(crear).toHaveBeenCalledWith({ nombre: 'Basura', perfilId: perfiles[1].id, perfilNombre: 'Staff' }),
    )
  })

  it('muestra el error de la acción y no cierra', async () => {
    const crear = vi.fn().mockResolvedValue({ ok: false, error: 'Ya existe un domicilio o cuenta con ese nombre' })
    render(<CrearCuentaServicioDialog perfiles={perfiles} crear={crear} />)
    await userEvent.click(screen.getByRole('button', { name: /Crear cuenta de servicio/ }))
    await userEvent.type(screen.getByLabelText(/Nombre/), 'Basura')
    await userEvent.click(screen.getByRole('combobox'))
    await userEvent.click(screen.getByRole('option', { name: 'Servicios' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(crear).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
  })
})
