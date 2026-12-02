import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Paginador } from './paginador'

const push = vi.fn()
const replace = vi.fn()
let query = ''
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace }),
  usePathname: () => '/movimientos',
  useSearchParams: () => new URLSearchParams(query),
}))

describe('Paginador', () => {
  beforeEach(() => {
    push.mockClear()
    replace.mockClear()
    query = ''
  })

  it('no se muestra con una sola página', () => {
    const { container } = render(<Paginador pagina={1} paginas={1} total={10} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('muestra el rango y conserva los demás parámetros', async () => {
    query = 'q=juan&tipo=2&pagina=2'
    render(<Paginador pagina={2} paginas={25} total={1234} />)
    expect(screen.getByText(/Mostrando 51–100 de 1,234/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }))
    expect(push).toHaveBeenCalledWith('/movimientos?q=juan&tipo=2&pagina=3')
    await userEvent.click(screen.getByRole('button', { name: 'Anterior' }))
    expect(push).toHaveBeenLastCalledWith('/movimientos?q=juan&tipo=2')
  })

  it('deshabilita Anterior en la primera y Siguiente en la última', () => {
    const { rerender } = render(<Paginador pagina={1} paginas={3} total={120} />)
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled()
    rerender(<Paginador pagina={3} paginas={3} total={120} />)
    expect(screen.getByRole('button', { name: 'Siguiente' })).toBeDisabled()
    expect(screen.getByText(/Mostrando 101–120 de 120/)).toBeInTheDocument()
  })

  it('corrige la URL cuando ?pagina= quedó fuera de rango', () => {
    query = 'q=juan&pagina=999'
    render(<Paginador pagina={25} paginas={25} total={1234} />)
    expect(replace).toHaveBeenCalledWith('/movimientos?q=juan&pagina=25', { scroll: false })
  })

  it('quita ?pagina= si la página real es la 1 y no corrige una URL válida', () => {
    query = 'pagina=7'
    const { unmount } = render(<Paginador pagina={1} paginas={1} total={3} />)
    expect(replace).toHaveBeenCalledWith('/movimientos', { scroll: false })
    unmount()
    replace.mockClear()
    query = 'pagina=2'
    render(<Paginador pagina={2} paginas={3} total={120} />)
    expect(replace).not.toHaveBeenCalled()
  })
})
