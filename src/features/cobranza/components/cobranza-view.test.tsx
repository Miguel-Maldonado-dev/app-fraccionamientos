import { render, screen } from '@testing-library/react'
import type { ResumenCobranza } from '../queries'
import { CobranzaView, filtrarResumen } from './cobranza-view'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))

const base: ResumenCobranza = {
  id: 1,
  nombre: 'Lago',
  activo: true,
  mensualidad: 1000,
  pendientes: 0,
  vencidas: 0,
  importePendiente: 0,
  importeVencido: 0,
  ultimoPago: null, diaVencimiento: 5,
}
const rows: ResumenCobranza[] = [
  base,
  { ...base, id: 2, nombre: 'Bosque', pendientes: 2, vencidas: 1, importePendiente: 2000, importeVencido: 1000 },
  { ...base, id: 3, nombre: 'Río', pendientes: 1, importePendiente: 1000 },
]

describe('cobranza', () => {
  it('filtra por estatus', () => {
    expect(filtrarResumen(rows, 'vencidas').map((r) => r.id)).toEqual([2])
    expect(filtrarResumen(rows, 'pendientes').map((r) => r.id)).toEqual([2, 3])
    expect(filtrarResumen(rows, 'al_corriente').map((r) => r.id)).toEqual([1])
    expect(filtrarResumen(rows, null)).toHaveLength(3)
  })

  it('los pagos extra del mes van en su propia tarjeta', () => {
    render(<CobranzaView rows={rows} cobradoMes={500} extrasMes={5000} periodo={{ anio: 2026, mes: 11 }} generar={vi.fn()} />)
    expect(screen.getByText('Extras en noviembre')).toBeInTheDocument()
    expect(screen.getByText('$5,000.00')).toBeInTheDocument()
  })

  it('muestra métricas, filas con enlace al detalle y el botón de generar', () => {
    render(<CobranzaView rows={rows} cobradoMes={500} periodo={{ anio: 2026, mes: 11 }} generar={vi.fn()} />)
    expect(screen.getByText('Cobrado en noviembre')).toBeInTheDocument()
    expect(screen.getAllByText('Vencido').length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: /Generar cuotas/ })).toBeInTheDocument()
    expect(screen.getAllByText('Bosque').length).toBeGreaterThan(0)
  })
})
