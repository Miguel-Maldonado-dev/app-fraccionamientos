import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, test } from 'vitest'
import type { CuotaInfo } from '../queries'
import { CuotasTable } from './cuotas-table'

const row = (id: number, direccion: string, estatus: string, importe = 1500): CuotaInfo =>
  ({
    id,
    direccion,
    periodo: 'Marzo 2026',
    concepto: 'Mantenimiento',
    importe_cuota: importe,
    fecha_vencimiento_formated: '10/03/2026',
    estatus,
  }) as CuotaInfo

describe('CuotasTable', () => {
  test('muestra todas las filas recibidas (el servidor ya filtró y paginó), sin pie de paginación local', () => {
    const muchas = Array.from({ length: 30 }, (_, i) => row(i + 1, `Calle ${i + 1}`, 'Pagado'))
    render(<CuotasTable rows={muchas} />)
    expect(screen.getAllByText(/^Calle \d+$/)).toHaveLength(30)
    expect(screen.queryByText(/Filas por página/)).not.toBeInTheDocument()
  })

  test('sin orden por columna: la lista ya viene paginada y ordenada del servidor', () => {
    const data = [row(1, 'Calle A 1', 'Pagado', 100), row(2, 'Calle B 2', 'Pagado', 900)]
    render(<CuotasTable rows={data} />)
    expect(within(screen.getByRole('columnheader', { name: 'Importe' })).queryByRole('button')).toBeNull()
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0].textContent).toBe('Calle A 1')
  })
})
