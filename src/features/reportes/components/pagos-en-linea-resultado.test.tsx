import { render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { totalesEnLinea } from '../totals'
import { FILAS_EN_LINEA, filaEnLinea } from './en-linea-fixtures'
import { PagosEnLineaResultado } from './pagos-en-linea-resultado'

describe('totalesEnLinea', () => {
  test('cobrado y comisiones solo de lo registrado; revisar aparte', () => {
    expect(totalesEnLinea(FILAS_EN_LINEA)).toEqual({
      cobrado: 1500,
      comisiones: 66.12,
      neto: 1433.88,
      revisar: { cantidad: 1, importe: 300 },
    })
  })

  test('la comisión a cargo del residente no se resta', () => {
    const t = totalesEnLinea([filaEnLinea({ comision: 20, comision_a_cargo: 'residente' })])
    expect(t).toMatchObject({ cobrado: 500, comisiones: 0, neto: 500 })
  })

  test('si Stripe cobró más que lo sumado al residente, se resta la diferencia absorbida', () => {
    const t = totalesEnLinea([filaEnLinea({ comision: 25, comision_a_cargo: 'residente', comision_absorbida: 5 })])
    expect(t).toMatchObject({ cobrado: 500, comisiones: 5, neto: 495 })
  })
})

describe('PagosEnLineaResultado', () => {
  test('una fila por cuota, la comisión una vez y el intento por revisar marcado', () => {
    render(<PagosEnLineaResultado rows={FILAS_EN_LINEA} />)
    const tabla = screen.getByRole('table')
    expect(within(tabla).getAllByText('Registrado')).toHaveLength(3)
    expect(within(tabla).getAllByText('Por revisar')).toHaveLength(1)
    expect(within(tabla).getAllByText('$66.12')).toHaveLength(1)
    expect(within(tabla).getByText('Residente eliminado')).toBeInTheDocument()
    // El encabezado "Residente" más la marca de la comisión a cargo del residente.
    expect(within(tabla).getAllByText('Residente')).toHaveLength(2)
    expect(within(tabla).getByText('Cuota ya pagada')).toBeInTheDocument()
    expect(within(tabla).getByText('pi_2')).toBeInTheDocument()
  })

  test('muestra los totales', () => {
    render(<PagosEnLineaResultado rows={FILAS_EN_LINEA} />)
    expect(screen.getByText('$1,500.00')).toBeInTheDocument()
    expect(screen.getByText('$1,433.88')).toBeInTheDocument()
    expect(screen.getByText('1 intento, fuera del total')).toBeInTheDocument()
  })

  test('sin filas muestra el estado vacío', () => {
    render(<PagosEnLineaResultado rows={[]} />)
    expect(screen.getByText('No hay pagos en línea en este periodo')).toBeInTheDocument()
  })
})
