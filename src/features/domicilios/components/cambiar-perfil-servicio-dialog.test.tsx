import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CambiarPerfilServicioDialog } from './cambiar-perfil-servicio-dialog'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))
vi.mock('../actions', () => ({ cambiarPerfilServicio: vi.fn() }))

const perfiles = [
  { id: '3f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f', nombre: 'Servicios' },
  { id: '4f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f', nombre: 'Staff' },
]

beforeEach(() => vi.clearAllMocks())

describe('CambiarPerfilServicioDialog', () => {
  it('sin perfiles el botón está deshabilitado', () => {
    render(<CambiarPerfilServicioDialog domicilioId={5} perfiles={null} perfilActualNombre="Servicios" />)
    expect(screen.getByRole('button', { name: /Cambiar perfil/ })).toBeDisabled()
  })

  it('envía el perfil elegido con su nombre y refresca', async () => {
    const cambiar = vi.fn().mockResolvedValue({ ok: true, data: undefined })
    render(
      <CambiarPerfilServicioDialog domicilioId={5} perfiles={perfiles} perfilActualNombre="Servicios" cambiar={cambiar} />,
    )
    await userEvent.click(screen.getByRole('button', { name: /Cambiar perfil/ }))
    await userEvent.click(screen.getByRole('combobox'))
    await userEvent.click(screen.getByRole('option', { name: 'Staff' }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(cambiar).toHaveBeenCalledWith(5, perfiles[1].id, 'Staff'))
    expect(refresh).toHaveBeenCalled()
  })

  it('preselecciona el perfil actual por nombre', async () => {
    render(<CambiarPerfilServicioDialog domicilioId={5} perfiles={perfiles} perfilActualNombre="Staff" cambiar={vi.fn()} />)
    await userEvent.click(screen.getByRole('button', { name: /Cambiar perfil/ }))
    expect(screen.getByRole('combobox')).toHaveTextContent('Staff')
  })

  it('muestra el error de la acción y no cierra', async () => {
    const cambiar = vi.fn().mockResolvedValue({ ok: false, error: 'Solo las cuentas de servicio tienen perfil de acceso propio.' })
    render(
      <CambiarPerfilServicioDialog domicilioId={5} perfiles={perfiles} perfilActualNombre="Servicios" cambiar={cambiar} />,
    )
    await userEvent.click(screen.getByRole('button', { name: /Cambiar perfil/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }))
    await waitFor(() => expect(cambiar).toHaveBeenCalledWith(5, perfiles[0].id, 'Servicios'))
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument()
    expect(refresh).not.toHaveBeenCalled()
  })
})
