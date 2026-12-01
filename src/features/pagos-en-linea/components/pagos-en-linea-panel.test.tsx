import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PagosEnLineaPanel } from './pagos-en-linea-panel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })

describe('PagosEnLineaPanel', () => {
  it('administrador: solo lectura, sin botones de conexión ni selector si no hay cuenta', () => {
    render(<PagosEnLineaPanel estado="sin_conectar" comisionACargo={null} guardarComision={vi.fn()} />)
    expect(screen.getByTestId('estado-stripe')).toHaveTextContent('Sin conectar')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByText('Quién paga la comisión')).not.toBeInTheDocument()
  })

  it('administrador con cuenta activa: ve el selector de comisión', () => {
    render(<PagosEnLineaPanel estado="activa" comisionACargo="residente" guardarComision={vi.fn()} />)
    expect(screen.getByTestId('estado-stripe')).toHaveTextContent('Activa')
    expect(screen.getByText('Quién paga la comisión')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Conectar|enlace/ })).not.toBeInTheDocument()
  })

  it('consola: "Conectar Stripe" genera el enlace y permite abrirlo', async () => {
    const generarEnlace = vi.fn(() => ok({ url: 'https://connect.stripe.com/setup/abc' }))
    render(
      <PagosEnLineaPanel
        estado="sin_conectar"
        comisionACargo={null}
        guardarComision={vi.fn()}
        acciones={{ generarEnlace, actualizar: vi.fn(), desconectar: vi.fn() }}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Desconectar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Conectar Stripe' }))
    await waitFor(() => expect(screen.getByTestId('enlace-alta')).toHaveTextContent('https://connect.stripe.com/setup/abc'))
    expect(screen.getByRole('link', { name: /Abrir/ })).toHaveAttribute('href', 'https://connect.stripe.com/setup/abc')
    expect(screen.getByRole('button', { name: /Copiar/ })).toBeInTheDocument()
    expect(refresh).toHaveBeenCalled()
  })

  it('consola pendiente: regenerar, actualizar y desconectar con confirmación', async () => {
    const desconectar = vi.fn(() => ok(undefined))
    const actualizar = vi.fn(() => ok({ activa: false }))
    render(
      <PagosEnLineaPanel
        estado="pendiente"
        comisionACargo="fraccionamiento"
        guardarComision={vi.fn()}
        acciones={{ generarEnlace: vi.fn(), actualizar, desconectar }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Generar enlace de alta' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar estado' }))
    expect(actualizar).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Desconectar' }))
    expect(desconectar).not.toHaveBeenCalled()
    const botones = await screen.findAllByRole('button', { name: 'Desconectar' })
    await userEvent.click(botones[botones.length - 1])
    await waitFor(() => expect(desconectar).toHaveBeenCalled())
  })
})
