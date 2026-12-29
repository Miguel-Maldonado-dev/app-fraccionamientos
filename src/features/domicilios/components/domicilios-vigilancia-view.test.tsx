import { describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { DomiciliosVigilanciaView } from './domicilios-vigilancia-view'

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))
const { replace, push } = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push }),
  usePathname: () => '/domicilios',
  useSearchParams: () => new URLSearchParams('pagina=2'),
}))

const rows = [
  { domicilioId: 1, direccion: 'Lago 1', residentePrincipal: 'Ana Pérez', telefonoMascara: '614 *** **67', tieneTelefono: true, accesoActivo: true, esServicio: false },
  { domicilioId: 2, direccion: 'Lago 2', residentePrincipal: null, telefonoMascara: null, tieneTelefono: false, accesoActivo: false, esServicio: false },
]
const pagina = { filas: rows, total: 2, pagina: 1, paginas: 1 }

describe('DomiciliosVigilanciaView', () => {
  test('muestra máscara, estado y sin teléfono; sin enlaces de detalle', () => {
    render(<DomiciliosVigilanciaView pagina={pagina} verTelefono={vi.fn()} />)
    expect(screen.getAllByText('614 *** **67').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Acceso activo').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Acceso restringido').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sin teléfono registrado').length).toBeGreaterThan(0)
    expect(document.querySelector('a[href*="/domicilios/"]')).toBeNull()
  })

  test('una cuenta de servicio lleva la etiqueta "Servicio"; un domicilio no', () => {
    const servicio = { ...rows[1], domicilioId: 3, direccion: 'Basura', esServicio: true }
    render(<DomiciliosVigilanciaView pagina={{ ...pagina, filas: [rows[0], servicio] }} verTelefono={vi.fn()} />)
    expect(screen.getAllByText('Servicio').length).toBeGreaterThan(0)
    for (const el of screen.getAllByText('Servicio')) expect(el.closest('tr')?.textContent).toContain('Basura')
  })

  test('"Ver teléfono" muestra el número completo', async () => {
    const ver = vi.fn().mockResolvedValue({ ok: true, data: { telefono: '6141234567' } })
    render(<DomiciliosVigilanciaView pagina={pagina} verTelefono={ver} />)
    await userEvent.click(screen.getAllByRole('button', { name: /ver teléfono/i })[0])
    expect(ver).toHaveBeenCalledWith(1)
    await waitFor(() => expect(screen.getAllByText('6141234567').length).toBeGreaterThan(0))
  })

  test('error del límite se avisa', async () => {
    const ver = vi.fn().mockResolvedValue({ ok: false, error: 'Has consultado demasiados teléfonos, espera un momento' })
    render(<DomiciliosVigilanciaView pagina={pagina} verTelefono={ver} />)
    await userEvent.click(screen.getAllByRole('button', { name: /ver teléfono/i })[0])
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Has consultado demasiados teléfonos, espera un momento'))
  })

  test('la búsqueda escribe ?q= en la URL y regresa a la página 1', async () => {
    render(<DomiciliosVigilanciaView pagina={pagina} verTelefono={vi.fn()} />)
    await userEvent.type(screen.getByPlaceholderText(/buscar/i), 'ana')
    await waitFor(() => expect(replace).toHaveBeenCalledWith('/domicilios?q=ana', { scroll: false }))
  })

  test('muestra el paginador con más de una página', () => {
    render(<DomiciliosVigilanciaView pagina={{ filas: rows, total: 120, pagina: 2, paginas: 3 }} verTelefono={vi.fn()} />)
    expect(screen.getByText(/Mostrando 51–100 de 120/)).toBeInTheDocument()
  })
})
