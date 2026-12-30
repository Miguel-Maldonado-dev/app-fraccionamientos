import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { DomicilioInfo, FiltrosDomicilios } from '../queries'
import { DomiciliosGestionView } from './domicilios-gestion-view'

const replace = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  usePathname: () => '/domicilios',
  useSearchParams: () => new URLSearchParams(),
}))

const fila = (o: Partial<DomicilioInfo>): DomicilioInfo => ({
  id: 1,
  direccion: 'LAGO 1',
  fecha_alta: '2026-01-05',
  observaciones: null,
  residente_principal: 'Ana',
  id_concepto: 1,
  tipo_cuota: 'Mensual',
  medios: null,
  estatus: 'Al corriente',
  acceso: 'Activo',
  acceso_manual: false,
  es_servicio: false,
  perfil_servicio_nombre: null,
  ...o,
})
const filtros = (o: Partial<FiltrosDomicilios> = {}): FiltrosDomicilios => ({
  q: '', estatus: null, tipoCuota: null, acceso: null, vista: 'domicilios', ...o,
})
const pagina = (filas: DomicilioInfo[]) => ({ filas, pagina: 1, paginas: 1, total: filas.length })
const props = {
  resumen: { total: 1, alCorriente: 1, morosos: 0 },
  tiposCuota: [{ value: 'Mensual', label: 'Mensual' }],
  conteos: { domicilios: 1, servicio: 2 },
  mostrarAcceso: true,
}

beforeEach(() => replace.mockClear())

describe('DomiciliosGestionView · vistas', () => {
  it('por omisión muestra la vista de domicilios con métricas y filtros de cobranza', () => {
    render(<DomiciliosGestionView {...props} pagina={pagina([fila({})])} filtros={filtros()} />)
    expect(screen.getByRole('radio', { name: /Domicilios/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('Total de unidades')).toBeInTheDocument()
    expect(screen.getByText('Tipo de cuota', { selector: 'label' })).toBeInTheDocument()
    expect(screen.getByText('Estatus', { selector: 'label' })).toBeInTheDocument()
  })

  it('la vista de servicio no muestra métricas ni filtros de cobranza y explica qué son', () => {
    const svc = fila({ id: 9, direccion: 'BASURA', es_servicio: true, tipo_cuota: null, perfil_servicio_nombre: 'Servicios' })
    render(<DomiciliosGestionView {...props} pagina={pagina([svc])} filtros={filtros({ vista: 'servicio' })} />)
    expect(screen.getByRole('radio', { name: /Cuentas de servicio/ })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByText('Total de unidades')).not.toBeInTheDocument()
    expect(screen.queryByText('Tipo de cuota', { selector: 'label' })).not.toBeInTheDocument()
    expect(screen.queryByText('Estatus', { selector: 'label' })).not.toBeInTheDocument()
    expect(screen.getByText('Acceso', { selector: 'label' })).toBeInTheDocument()
    expect(screen.getByText(/No generan cuotas ni cuentan en los indicadores/)).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Perfil de acceso/ })).toBeInTheDocument()
  })

  it('cambiar de vista reinicia los filtros y escribe ?vista=servicio', async () => {
    render(<DomiciliosGestionView {...props} pagina={pagina([fila({})])} filtros={filtros({ estatus: 'Moroso' })} />)
    await userEvent.click(screen.getByRole('radio', { name: /Cuentas de servicio/ }))
    expect(replace).toHaveBeenCalledWith('/domicilios?vista=servicio')
  })

  it('volver a domicilios deja la URL limpia', async () => {
    render(<DomiciliosGestionView {...props} pagina={pagina([])} filtros={filtros({ vista: 'servicio' })} />)
    await userEvent.click(screen.getByRole('radio', { name: /Domicilios/ }))
    expect(replace).toHaveBeenCalledWith('/domicilios')
  })

  it('vista de servicio vacía invita a crear una cuenta', () => {
    render(<DomiciliosGestionView {...props} pagina={pagina([])} filtros={filtros({ vista: 'servicio' })} />)
    expect(screen.getByText('Sin cuentas de servicio')).toBeInTheDocument()
    expect(screen.getByText(/Crear cuenta de servicio/)).toBeInTheDocument()
  })
})
