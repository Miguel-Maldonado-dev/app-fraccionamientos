import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PagosEnLineaFiltros } from './pagos-en-linea-filtros'

const { replace, error } = vi.hoisted(() => ({ replace: vi.fn(), error: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace }), usePathname: () => '/reportes' }))
vi.mock('sonner', () => ({ toast: { error } }))

describe('PagosEnLineaFiltros', () => {
  beforeEach(() => {
    replace.mockClear()
    error.mockClear()
  })

  it('Buscar pone la pestaña y las fechas en la URL', async () => {
    render(<PagosEnLineaFiltros inicio="2026-01-01" fin="2026-01-31" />)
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(replace).toHaveBeenCalledWith('/reportes?tab=en-linea&inicio=2026-01-01&fin=2026-01-31')
  })

  it('sin fechas avisa y no busca', async () => {
    render(<PagosEnLineaFiltros />)
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(error).toHaveBeenCalled()
    expect(replace).not.toHaveBeenCalled()
  })

  it('Limpiar vuelve a la pestaña sin filtros', async () => {
    render(<PagosEnLineaFiltros inicio="2026-01-01" fin="2026-01-31" />)
    await userEvent.click(screen.getByRole('button', { name: /Limpiar/ }))
    expect(replace).toHaveBeenLastCalledWith('/reportes?tab=en-linea')
  })
})
