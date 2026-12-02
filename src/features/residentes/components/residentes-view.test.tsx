import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ResidenteConDomicilio } from '../queries'
import { ResidentesView } from './residentes-view'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace, push: vi.fn(), refresh: vi.fn() }),
  usePathname: () => '/residentes',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('../actions', () => ({ eliminarResidente: vi.fn(), crearResidente: vi.fn(), actualizarResidente: vi.fn() }))
vi.mock('../cuentas-actions', () => ({ quitarAccesoApp: vi.fn(), desligarDispositivo: vi.fn() }))

type Row = ResidenteConDomicilio
const row = (id: number, nombre: string, direccion: string, user_id: string | null = null): Row => ({
  id,
  domicilio_id: id,
  fraccionamiento_id: 1,
  nombre,
  direccion,
  telefono: '5551234567',
  es_principal: id === 1,
  user_id,
  created_at: '2026-11-13T00:00:00Z',
})
const rows = [row(1, 'Ever Hernandez', 'LAGO UNO'), row(2, 'Ana Lopez', 'LAGO DOS')]
const domicilios = [{ id: 1, direccion: 'LAGO UNO' }]
const pag = (filas: Row[], total = filas.length) => ({ filas, total, pagina: 1, paginas: Math.max(1, Math.ceil(total / 50)) })

afterEach(() => {
  vi.useRealTimers()
  replace.mockClear()
})

describe('ResidentesView', () => {
  test('Residente es la primera columna y el domicilio lleva al detalle', () => {
    render(<ResidentesView pagina={pag(rows)} domicilios={domicilios} />)
    const encabezados = screen.getAllByRole('columnheader').map((c) => c.textContent)
    expect(encabezados.slice(0, 3)).toEqual(['Residente', 'Teléfono', 'Domicilio'])
    expect(encabezados.at(-1)).toBe('Acciones')
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toHaveAttribute('href', '/domicilios/1')
    expect(screen.getByRole('button', { name: 'Editar Ever Hernandez' })).toBeInTheDocument()
    expect(screen.queryByText('App')).not.toBeInTheDocument()
  })

  test('con acceso a la app: columna App y acciones de la cuenta', () => {
    const conCuenta = [row(1, 'Ever Hernandez', 'LAGO UNO', 'u1'), row(2, 'Ana Lopez', 'LAGO DOS')]
    render(<ResidentesView pagina={pag(conCuenta)} domicilios={domicilios} accesoApp dispositivos={[]} puedeDesligar />)
    expect(screen.getByRole('columnheader', { name: 'App' })).toBeInTheDocument()
    expect(screen.getByText('Con acceso')).toBeInTheDocument()
    expect(screen.getByText('Sin acceso')).toBeInTheDocument()
  })

  test('buscar escribe ?q= en la URL tras 300 ms (regresa a la página 1)', () => {
    vi.useFakeTimers()
    render(<ResidentesView pagina={pag(rows)} domicilios={domicilios} />)
    const input = screen.getByPlaceholderText('Buscar por nombre, teléfono o domicilio...')
    fireEvent.change(input, { target: { value: 'hernandez' } })
    expect(replace).not.toHaveBeenCalled()
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(replace).toHaveBeenCalledWith('/residentes?q=hernandez', { scroll: false })
  })

  test('Limpiar filtros vacía el buscador y la URL, sin reaplicar la búsqueda', () => {
    vi.useFakeTimers()
    render(<ResidentesView pagina={pag(rows)} domicilios={domicilios} />)
    const input = screen.getByPlaceholderText('Buscar por nombre, teléfono o domicilio...')
    fireEvent.change(input, { target: { value: 'hernandez' } })
    fireEvent.click(screen.getByRole('button', { name: /Limpiar filtros/ }))
    expect(input).toHaveValue('')
    expect(replace).toHaveBeenCalledWith('/residentes')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    expect(input).toHaveValue('')
    expect(replace).not.toHaveBeenCalledWith(expect.stringContaining('q='), expect.anything())
  })

  test('con más de una página muestra el paginador del servidor', () => {
    render(<ResidentesView pagina={{ filas: rows, total: 120, pagina: 2, paginas: 3 }} domicilios={domicilios} />)
    expect(screen.getByText(/Mostrando 51–100 de 120/)).toBeInTheDocument()
    expect(screen.queryByText(/Filas por página/)).not.toBeInTheDocument()
  })
})
