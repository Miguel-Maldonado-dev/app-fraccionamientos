import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FilterBar } from './filter-bar'

describe('FilterBar', () => {
  it('shows clear button and calls onClear', async () => {
    const onClear = vi.fn()
    render(<FilterBar onClear={onClear}><span>x</span></FilterBar>)
    await userEvent.click(screen.getByRole('button', { name: 'Limpiar filtros' }))
    expect(onClear).toHaveBeenCalled()
  })
  it('celular: rejilla de dos columnas; desde sm, filtros en línea (sm:flex-row sobre el flex-col de Card)', () => {
    const { container } = render(<FilterBar><span>x</span></FilterBar>)
    const card = container.querySelector('[data-slot="card"]')
    expect(card).toHaveClass('grid', 'grid-cols-2', 'sm:flex', 'sm:flex-row')
    // flex-col de Card queda, pero en celular es grid y desde sm lo reemplaza sm:flex-row.
  })
  it('no button without onClear', () => {
    render(<FilterBar><span>x</span></FilterBar>)
    expect(screen.queryByRole('button')).toBeNull()
  })
})
