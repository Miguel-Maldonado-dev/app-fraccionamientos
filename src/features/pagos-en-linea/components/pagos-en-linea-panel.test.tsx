import { toast } from 'sonner'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PagosEnLineaPanel } from './pagos-en-linea-panel'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh, push: vi.fn() }) }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

const ok = <T,>(data: T) => Promise.resolve({ ok: true as const, data })
const base = {
  conectarExistente: vi.fn(),
  generarInvitacion: vi.fn(),
  generarEnlace: vi.fn(),
  actualizar: vi.fn(),
  desconectar: vi.fn(),
}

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
        acciones={{ ...base, generarEnlace }}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Desconectar' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Crear cuenta nueva' }))
    await waitFor(() => expect(screen.getByTestId('enlace-alta')).toHaveTextContent('https://connect.stripe.com/setup/abc'))
    expect(screen.getByRole('link', { name: /Abrir/ })).toHaveAttribute('href', 'https://connect.stripe.com/setup/abc')
    expect(screen.getByRole('button', { name: /Copiar/ })).toBeInTheDocument()
    expect(refresh).toHaveBeenCalled()
  })

  it('consola pendiente: regenerar, actualizar y desconectar con confirmación', async () => {
    const desconectar = vi.fn(() => ok({}))
    const actualizar = vi.fn(() => ok({ activa: false }))
    render(
      <PagosEnLineaPanel
        estado="pendiente"
        comisionACargo="fraccionamiento"
        guardarComision={vi.fn()}
        acciones={{ ...base, actualizar, desconectar }}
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

  it('desconectar con aviso de revocación muestra toast.warning', async () => {
    const desconectar = vi.fn(() => ok({ aviso: 'Se desconectó, pero no se pudo revocar' }))
    render(
      <PagosEnLineaPanel estado="pendiente" comisionACargo="fraccionamiento" guardarComision={vi.fn()} acciones={{ ...base, desconectar }} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Desconectar' }))
    const botones = await screen.findAllByRole('button', { name: 'Desconectar' })
    await userEvent.click(botones[botones.length - 1])
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith('Se desconectó, pero no se pudo revocar'))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('consola sin conectar: muestra los tres botones y el enlace de invitación con su vencimiento', async () => {
    const generarInvitacion = vi.fn(() =>
      ok({ url: 'https://app.test/stripe/conectar/tok', expira: '2026-12-18T18:00:00.000Z' }),
    )
    render(
      <PagosEnLineaPanel
        estado="sin_conectar"
        comisionACargo={null}
        acciones={{ ...base, generarInvitacion }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Crear cuenta nueva' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Conectar cuenta existente' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Enlace para el dueño de la cuenta' }))
    await waitFor(() =>
      expect(screen.getByTestId('enlace-invitacion')).toHaveTextContent('https://app.test/stripe/conectar/tok'),
    )
    expect(screen.getByTestId('vencimiento-invitacion')).toHaveTextContent(/^Vence el .*2026/)
    expect(screen.getByRole('button', { name: /Copiar/ })).toBeInTheDocument()
  })

  it('consola: "Conectar cuenta existente" redirige a Stripe', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    const conectarExistente = vi.fn(() => ok({ url: 'https://connect.stripe.com/oauth/authorize?x=1' }))
    render(
      <PagosEnLineaPanel estado="sin_conectar" comisionACargo={null} acciones={{ ...base, conectarExistente }} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Conectar cuenta existente' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://connect.stripe.com/oauth/authorize?x=1'))
    vi.unstubAllGlobals()
  })

  it('consola con cuenta vinculada: sin "Generar enlace de alta", con Desconectar', () => {
    render(
      <PagosEnLineaPanel estado="activa" origen="vinculada" comisionACargo="fraccionamiento" acciones={base} />,
    )
    expect(screen.queryByRole('button', { name: 'Generar enlace de alta' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Desconectar' })).toBeInTheDocument()
  })

  it('administrador sin_conectar: conectar y crear; conectar redirige a Stripe', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    const conectarExistente = vi.fn(() => ok({ url: 'https://connect.stripe.com/oauth/authorize?y=1' }))
    render(
      <PagosEnLineaPanel
        estado="sin_conectar"
        comisionACargo={null}
        guardarComision={vi.fn()}
        accionesAdmin={{ conectarExistente, crearCuenta: vi.fn() }}
      />,
    )
    expect(screen.getByRole('button', { name: 'Crear cuenta nueva' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Conectar mi cuenta de Stripe' }))
    await waitFor(() => expect(assign).toHaveBeenCalledWith('https://connect.stripe.com/oauth/authorize?y=1'))
    vi.unstubAllGlobals()
  })

  it('administrador con cuenta creada pendiente: solo "Continuar alta"', () => {
    render(
      <PagosEnLineaPanel
        estado="pendiente"
        origen="creada"
        comisionACargo="fraccionamiento"
        accionesAdmin={{ conectarExistente: vi.fn(), crearCuenta: vi.fn() }}
      />,
    )
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Continuar alta'])
  })

  it.each([
    ['activa', 'creada'],
    ['activa', 'vinculada'],
    ['pendiente', 'vinculada'],
  ] as const)('administrador con cuenta %s %s: ningún botón', (estado, origen) => {
    render(
      <PagosEnLineaPanel
        estado={estado}
        origen={origen}
        comisionACargo="fraccionamiento"
        accionesAdmin={{ conectarExistente: vi.fn(), crearCuenta: vi.fn() }}
      />,
    )
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('consola con cuenta creada activa: sin "Generar enlace de alta"', () => {
    render(<PagosEnLineaPanel estado="activa" origen="creada" comisionACargo="fraccionamiento" acciones={base} />)
    expect(screen.queryByRole('button', { name: 'Generar enlace de alta' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Actualizar estado' })).toBeInTheDocument()
  })

  it('administrador con cuenta activa: aviso de que ya puede cobrar', () => {
    render(
      <PagosEnLineaPanel
        estado="activa"
        origen="creada"
        comisionACargo="fraccionamiento"
        accionesAdmin={{ conectarExistente: vi.fn(), crearCuenta: vi.fn(), actualizar: vi.fn() }}
      />,
    )
    expect(screen.getByTestId('stripe-activa-admin')).toHaveTextContent('Tu cuenta de Stripe está activa')
    expect(screen.queryByRole('button', { name: 'Actualizar estado' })).not.toBeInTheDocument()
  })

  it('administrador con cuenta pendiente: actualiza el estado', async () => {
    const actualizar = vi.fn(() => ok({ activa: true }))
    render(
      <PagosEnLineaPanel
        estado="pendiente"
        origen="vinculada"
        comisionACargo="fraccionamiento"
        accionesAdmin={{ conectarExistente: vi.fn(), crearCuenta: vi.fn(), actualizar }}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Actualizar estado' }))
    await waitFor(() => expect(actualizar).toHaveBeenCalled())
  })
})
