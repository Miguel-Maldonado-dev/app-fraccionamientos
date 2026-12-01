import { describe, expect, test, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { VigilanciaConfig } from './vigilancia-config'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))

const base = { perfilId: null, perfiles: [], crear: vi.fn(), guardar: vi.fn() }

describe('VigilanciaConfig', () => {
  test('sin titular: botón para crearlo', () => {
    render(<VigilanciaConfig {...base} titularId={null} estado="sin-configurar" />)
    expect(screen.getByRole('button', { name: 'Crear titular de vigilancia' })).toBeInTheDocument()
  })

  test('titular que ya no existe en access-core: aviso y botón para volver a crearlo', () => {
    render(<VigilanciaConfig {...base} titularId="t-viejo" estado="titular-perdido" />)
    expect(screen.getByText('El titular ya no existe en access-core')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Volver a crear titular de vigilancia' })).toBeInTheDocument()
  })

  test('titular vigente: no muestra el botón', () => {
    render(<VigilanciaConfig {...base} titularId="t" estado="listo" />)
    expect(screen.queryByRole('button', { name: /crear titular/i })).toBeNull()
  })
})
