import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { VistaDomiciliosSelector } from './vista-domicilios'

describe('VistaDomiciliosSelector', () => {
  it('muestra las dos vistas con su conteo y marca la activa', () => {
    render(<VistaDomiciliosSelector vista="domicilios" conteos={{ domicilios: 128, servicio: 3 }} onChange={vi.fn()} />)
    const domicilios = screen.getByRole('radio', { name: /Domicilios/ })
    const servicio = screen.getByRole('radio', { name: /Cuentas de servicio/ })
    expect(domicilios).toHaveAttribute('aria-checked', 'true')
    expect(servicio).toHaveAttribute('aria-checked', 'false')
    expect(domicilios).toHaveTextContent('128')
    expect(servicio).toHaveTextContent('3')
    expect(screen.getByRole('radiogroup', { name: 'Vista' })).toBeInTheDocument()
  })

  it('al elegir la otra vista avisa el cambio', async () => {
    const onChange = vi.fn()
    render(<VistaDomiciliosSelector vista="domicilios" conteos={{ domicilios: 2, servicio: 1 }} onChange={onChange} />)
    await userEvent.click(screen.getByRole('radio', { name: /Cuentas de servicio/ }))
    expect(onChange).toHaveBeenCalledWith('servicio')
  })

  it('elegir la vista activa no hace nada', async () => {
    const onChange = vi.fn()
    render(<VistaDomiciliosSelector vista="servicio" conteos={{ domicilios: 2, servicio: 1 }} onChange={onChange} />)
    await userEvent.click(screen.getByRole('radio', { name: /Cuentas de servicio/ }))
    expect(onChange).not.toHaveBeenCalled()
  })

  it('sin conteos no muestra números', () => {
    render(<VistaDomiciliosSelector vista="domicilios" onChange={vi.fn()} />)
    expect(screen.getByRole('radio', { name: 'Domicilios' })).toBeInTheDocument()
  })
})
