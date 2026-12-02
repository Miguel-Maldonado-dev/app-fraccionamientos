import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getCurrentUser = vi.hoisted(() => vi.fn())
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: () => getCurrentUser() }))
const createClient = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/server', () => ({ createClient: () => createClient() }))
const getResumenFinanciero = vi.hoisted(() => vi.fn())
const contarEstadoCuotas = vi.hoisted(() => vi.fn())
vi.mock('@/features/dashboard/queries', () => ({
  getResumenFinanciero: (...a: unknown[]) => getResumenFinanciero(...a),
  contarEstadoCuotas: (...a: unknown[]) => contarEstadoCuotas(...a),
}))
const listUltimosMovimientos = vi.hoisted(() => vi.fn())
vi.mock('@/features/movimientos/queries', () => ({
  listUltimosMovimientos: (...a: unknown[]) => listUltimosMovimientos(...a),
}))
const listAperturasVigilancia = vi.hoisted(() => vi.fn())
const pasesQrVigentesHoy = vi.hoisted(() => vi.fn())
vi.mock('@/features/vigilancia/queries', () => ({
  listAperturasVigilancia: (...a: unknown[]) => listAperturasVigilancia(...a),
  pasesQrVigentesHoy: (...a: unknown[]) => pasesQrVigentesHoy(...a),
}))
vi.mock('@/lib/dates', async (orig) => ({ ...(await orig<typeof import('@/lib/dates')>()), todayISO: () => '2026-11-30' }))

import DashboardPage from './page'

const apertura = (id: number) => ({
  id,
  fecha: '2026-11-30T18:05:00Z',
  guardia: null,
  acceso: `Acceso ${id}`,
  motivo: 'paqueteria',
  nota: null,
  domicilio: id === 1 ? 'Calle 1 #2' : null,
  resultado: 'opened',
})

beforeEach(() => {
  vi.clearAllMocks()
  getCurrentUser.mockResolvedValue({ id: 'u1', roleName: 'vigilancia', isActive: true, fraccionamientoId: 5 })
  listAperturasVigilancia.mockResolvedValue({ filas: [1, 2, 3, 4, 5].map(apertura), total: 8 })
  pasesQrVigentesHoy.mockResolvedValue({
    ok: true,
    pases: [{ id: 'q', domicilio: 'Calle 7', nombre: 'Visita Pedro', hasta: '2026-12-01T01:30:00Z' }],
  })
})

describe('Inicio de vigilancia', () => {
  it('muestra sus aperturas de hoy, los pases vigentes y accesos rápidos, sin datos financieros', async () => {
    render(await DashboardPage())
    expect(listAperturasVigilancia).toHaveBeenCalledWith(5, { desde: '2026-11-30', hasta: '2026-11-30' }, { userId: 'u1', limite: 5 })
    expect(pasesQrVigentesHoy).toHaveBeenCalledWith(5)
    expect(screen.getByText('Mis aperturas de hoy')).toBeInTheDocument()
    expect(screen.getByText('8')).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Últimas aperturas' })).getAllByRole('listitem')).toHaveLength(5)
    expect(screen.getByText('Acceso 1')).toBeInTheDocument()
    expect(screen.getByText(/Paquetería · Calle 1 #2/)).toBeInTheDocument()
    expect(screen.getByText('Visita Pedro')).toBeInTheDocument()
    expect(screen.getByText('Calle 7')).toBeInTheDocument()
    expect(screen.getByText('hasta 19:30')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Aperturas/ })).toHaveAttribute('href', '/aperturas')
    expect(screen.getByRole('link', { name: /Domicilios/ })).toHaveAttribute('href', '/domicilios')
    expect(createClient).not.toHaveBeenCalled()
    expect(getResumenFinanciero).not.toHaveBeenCalled()
  })

  it('si access-core falla muestra un aviso y el resto carga', async () => {
    pasesQrVigentesHoy.mockResolvedValue({ ok: false })
    render(await DashboardPage())
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudieron consultar los pases')
    expect(screen.getByText('Acceso 1')).toBeInTheDocument()
  })
})

describe('Inicio financiero', () => {
  it('pide solo 5 movimientos y cuenta unidades y morosos en SQL, sin leer los domicilios', async () => {
    getCurrentUser.mockResolvedValue({ id: 'u2', roleName: 'administrador', isActive: true, fraccionamientoId: 5 })
    const supabase = {}
    createClient.mockResolvedValue(supabase)
    getResumenFinanciero.mockResolvedValue(null)
    listUltimosMovimientos.mockResolvedValue([])
    contarEstadoCuotas.mockResolvedValue({ alCorriente: 1180, morosos: 20, total: 1200 })
    render(await DashboardPage())
    expect(listUltimosMovimientos).toHaveBeenCalledWith(supabase, 5)
    expect(contarEstadoCuotas).toHaveBeenCalledWith(supabase)
    expect(screen.getAllByText('1200').length).toBeGreaterThan(0)
  })
})
