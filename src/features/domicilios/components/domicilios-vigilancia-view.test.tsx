import { describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { DomiciliosVigilanciaView } from './domicilios-vigilancia-view'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const rows = [
  { domicilioId: 1, direccion: 'Lago 1', residentePrincipal: 'Ana Pérez', telefonoMascara: '614 *** **67', tieneTelefono: true, accesoActivo: true },
  { domicilioId: 2, direccion: 'Lago 2', residentePrincipal: null, telefonoMascara: null, tieneTelefono: false, accesoActivo: false },
]

describe('DomiciliosVigilanciaView', () => {
  test('muestra máscara, estado y sin teléfono; sin enlaces de detalle', () => {
    render(<DomiciliosVigilanciaView rows={rows} verTelefono={vi.fn()} />)
    expect(screen.getAllByText('614 *** **67').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Acceso activo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Acceso restringido').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sin teléfono registrado').length).toBeGreaterThan(0)
    expect(document.querySelector('a[href*="/domicilios/"]')).toBeNull()
  })

  test('"Ver teléfono" muestra el número completo', async () => {
    const ver = vi.fn().mockResolvedValue({ ok: true, data: { telefono: '6141234567' } })
    render(<DomiciliosVigilanciaView rows={rows} verTelefono={ver} />)
    await userEvent.click(screen.getAllByRole('button', { name: /ver teléfono/i })[0])
    expect(ver).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.getAllByText('6141234567').length).toBeGreaterThan(0))
  })

  test('error del límite se avisa', async () => {
    const ver = vi.fn().mockResolvedValue({ ok: false, error: 'Has consultado demasiados teléfonos, espera un momento' })
    render(<DomiciliosVigilanciaView rows={rows} verTelefono={ver} />)
    await userEvent.click(screen.getAllByRole('button', { name: /ver teléfono/i })[0])
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Has consultado demasiados teléfonos, espera un momento'))
  })

  test('busca por residente', async () => {
    render(<DomiciliosVigilanciaView rows={rows} verTelefono={vi.fn()} />)
    await userEvent.type(screen.getByPlaceholderText(/buscar/i), 'ana')
    await waitFor(() => expect(screen.queryAllByText('Lago 2')).toHaveLength(0))
    expect(screen.getAllByText('Lago 1').length).toBeGreaterThan(0)
  })
})
