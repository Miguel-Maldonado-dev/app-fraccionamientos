import { render, screen } from '@testing-library/react'
import type { CuotaPlataforma, ResumenCobranza } from '../queries'
import { CobranzaDetalleView } from './cobranza-detalle-view'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const f: ResumenCobranza = {
  id: 1,
  nombre: 'Lago',
  activo: true,
  mensualidad: 1500,
  pendientes: 1,
  vencidas: 1,
  importePendiente: 1500,
  importeVencido: 1500,
  ultimoPago: '2026-10-05', diaVencimiento: 5,
}
const cuotas: CuotaPlataforma[] = [
  {
    id: 2,
    anio: 2026,
    mes: 10,
    importe: 1500,
    fechaVencimiento: '2026-10-10',
    estatus: 'pagado',
    canceladaMotivo: null,
    pago: { id: 7, fechaPago: '2026-10-05', metodo: 'Efectivo', referencia: null, folio: 'x' },
  },
  { id: 3, anio: 2026, mes: 11, importe: 1500, fechaVencimiento: '2026-11-10', estatus: 'pendiente', canceladaMotivo: null, pago: null },
]
const acciones = {
  guardarMensualidad: vi.fn(),
  registrarPago: vi.fn(),
  eliminarPago: vi.fn(),
  cancelar: vi.fn(),
  reactivar: vi.fn(),
  crearCuota: vi.fn(),
  pagosExtra: { registrar: vi.fn() },
}

describe('detalle de cobranza', () => {
  it('muestra la mensualidad, el estatus calculado y el botón del recibo', () => {
    render(<CobranzaDetalleView fraccionamiento={f} cuotas={cuotas} metodos={[]} hoy="2026-11-23" acciones={acciones} />)
    expect(screen.getByLabelText('Mensualidad (MXN)')).toHaveValue(1500)
    expect(screen.getAllByText('Vencido').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Pagado').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Recibo de Octubre 2026' })).toBeInTheDocument()
  })
})

describe('opciones solo del super admin', () => {
  const cancelada: CuotaPlataforma = { ...cuotas[1], id: 4, mes: 9, estatus: 'cancelada', canceladaMotivo: 'Error' }
  const extra = [{ id: 1, concepto: 'Implementación', importe: 5000, fechaPago: '2026-11-01', metodo: 'Efectivo', referencia: null }]

  it('cobranza no ve "Eliminar cuota" ni "Eliminar" de pagos extra', async () => {
    const { default: userEvent } = await import('@testing-library/user-event')
    render(
      <CobranzaDetalleView fraccionamiento={f} cuotas={[cancelada]} pagosExtra={extra} metodos={[]} hoy="2026-11-23" acciones={acciones} />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Acciones de Septiembre 2026' }))
    expect(screen.queryByRole('menuitem', { name: 'Eliminar cuota' })).not.toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Acciones de Implementación' }))
    expect(screen.queryByRole('menuitem', { name: 'Eliminar' })).not.toBeInTheDocument()
  })

  it('el super admin sí los ve', async () => {
    const { default: userEvent } = await import('@testing-library/user-event')
    render(
      <CobranzaDetalleView
        fraccionamiento={f}
        cuotas={[cancelada]}
        pagosExtra={extra}
        metodos={[]}
        hoy="2026-11-23"
        acciones={{ ...acciones, eliminarCuota: vi.fn(), pagosExtra: { registrar: vi.fn(), eliminar: vi.fn() } }}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Acciones de Septiembre 2026' }))
    expect(screen.getByRole('menuitem', { name: 'Eliminar cuota' })).toBeInTheDocument()
    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Acciones de Implementación' }))
    expect(screen.getByRole('menuitem', { name: 'Eliminar' })).toBeInTheDocument()
  })
})
