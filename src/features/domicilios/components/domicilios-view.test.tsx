import { render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DomicilioInfo } from '../queries'
import { DomiciliosView } from './domicilios-view'

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }))

const row: DomicilioInfo = {
  id: 7,
  direccion: 'LAGO UNO',
  fecha_alta: '2026-01-05',
  observaciones: null,
  residente_principal: 'Ana',
  id_concepto: null,
  tipo_cuota: null,
  medios: null,
  estatus: null,
  acceso: null,
  acceso_manual: false,
  es_servicio: false,
  perfil_servicio_nombre: null,
}

describe('DomiciliosView', () => {
  it('sin instalación no muestra la columna ni el filtro de acceso', () => {
    render(<DomiciliosView rows={[row]} />)
    expect(screen.queryByRole('columnheader', { name: 'Acceso' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Acceso')).not.toBeInTheDocument()
  })

  it('con instalación muestra el acceso aplicado, la marca Manual y el filtro', () => {
    render(
      <DomiciliosView rows={[{ ...row, estatus: 'Al corriente', acceso: 'Inactivo', acceso_manual: true }]} mostrarAcceso />,
    )
    expect(screen.getByRole('columnheader', { name: 'Acceso' })).toBeInTheDocument()
    const fila = screen.getByRole('row', { name: /LAGO UNO/ })
    expect(within(fila).getByText('Inactivo')).toBeInTheDocument()
    expect(within(fila).getByText('Manual')).toBeInTheDocument()
    expect(screen.getByLabelText('Acceso')).toBeInTheDocument()
  })

  it('por defecto muestra estatus, métricas de pago y enlaces del administrador', () => {
    render(<DomiciliosView rows={[{ ...row, estatus: 'Moroso' }]} />)
    expect(screen.getByRole('columnheader', { name: 'Estatus' })).toBeInTheDocument()
    expect(screen.getByText('Morosos')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toHaveAttribute('href', '/domicilios/7')
  })

  it('mostrarEstatus=false: sin estatus, sin métricas ni filtro de pago, y con enlaces de consola', () => {
    render(
      <DomiciliosView
        rows={[row]}
        mostrarEstatus={false}
        hrefBase="/admin/fraccionamientos/5/domicilios"
      />,
    )
    expect(screen.queryByRole('columnheader', { name: 'Estatus' })).not.toBeInTheDocument()
    for (const t of ['Al corriente', 'Moroso', 'Morosos', 'Estatus']) {
      expect(screen.queryByText(t)).not.toBeInTheDocument()
    }
    expect(screen.getByText('Total de unidades')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toHaveAttribute(
      'href',
      '/admin/fraccionamientos/5/domicilios/7',
    )
  })

  it('el total "N de M" de la consola no cuenta cuentas de servicio', () => {
    render(
      <DomiciliosView
        rows={[row, { ...row, id: 8, direccion: 'BASURA', es_servicio: true, perfil_servicio_nombre: 'Servicios' }]}
        mostrarEstatus={false}
        maxDomicilios={1}
      />,
    )
    expect(screen.getByText('1 de 1')).toBeInTheDocument()
  })

  it('por omisión solo lista domicilios; el selector muestra cuántas cuentas de servicio hay', () => {
    const svc = { ...row, id: 8, direccion: 'BASURA', es_servicio: true, perfil_servicio_nombre: 'Servicios' }
    render(<DomiciliosView rows={[row, svc]} />)
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'BASURA' })).not.toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Cuentas de servicio/ })).toHaveTextContent('1')
  })

  it('la vista de servicio lista solo esas cuentas, sin métricas ni filtros de cobranza', async () => {
    const { default: userEvent } = await import('@testing-library/user-event')
    const user = userEvent.setup()
    const svc = { ...row, id: 8, direccion: 'BASURA', es_servicio: true, perfil_servicio_nombre: 'Servicios' }
    render(<DomiciliosView rows={[row, svc]} maxDomicilios={10} />)
    await user.click(screen.getByRole('radio', { name: /Cuentas de servicio/ }))
    expect(screen.getByRole('link', { name: 'BASURA' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'LAGO UNO' })).not.toBeInTheDocument()
    expect(screen.queryByText('Total de unidades')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Tipo de cuota')).not.toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Perfil de acceso/ })).toBeInTheDocument()
  })
})
