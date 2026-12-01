import { render, screen } from '@testing-library/react'
import { PagosPorRevisar } from './pagos-por-revisar'

describe('PagosPorRevisar', () => {
  it('sin intentos no muestra nada', () => {
    const { container } = render(<PagosPorRevisar rows={[]} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('muestra detalle y referencia del payment_intent', () => {
    render(
      <PagosPorRevisar
        rows={[{ id: 1, createdAt: '2026-11-20T10:00:00Z', total: 520, detalle: 'Cuota 4: ya pagada', paymentIntentId: 'pi_123' }]}
      />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Pagos en línea por revisar')
    expect(screen.getByText('pi_123')).toBeInTheDocument()
    expect(screen.getByText('Cuota 4: ya pagada')).toBeInTheDocument()
    expect(screen.getByText(/520\.00/)).toBeInTheDocument()
  })
})
