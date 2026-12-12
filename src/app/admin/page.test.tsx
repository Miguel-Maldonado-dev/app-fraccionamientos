import { render, screen } from '@testing-library/react'

const requireSuperAdminPage = vi.fn()
const requireConsolaPage = vi.fn()
vi.mock('@/lib/auth/require-super-admin-page', () => ({
  requireSuperAdminPage: () => requireSuperAdminPage(),
  requireConsolaPage: () => requireConsolaPage(),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }))
const listMetricas = vi.fn()
vi.mock('@/features/fraccionamientos/metricas', async (orig) => ({
  ...(await orig<typeof import('@/features/fraccionamientos/metricas')>()),
  listMetricasFraccionamientos: (...a: unknown[]) => listMetricas(...a),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT ${url}`)
  }),
}))
vi.mock('@/features/fraccionamientos/actions', () => ({ crearFraccionamiento: vi.fn(), actualizarFraccionamiento: vi.fn() }))

import AdminPage from './page'

describe('admin inicio', () => {
  beforeEach(() => {
    requireSuperAdminPage.mockReset().mockResolvedValue(undefined)
    requireConsolaPage.mockReset().mockResolvedValue({ id: 'u0', rol: 'super_admin' })
    listMetricas.mockReset().mockResolvedValue([
      { id: 1, nombre: 'Lago', activo: true, domicilios: 3, residentes: 4, usuariosActivos: 1, tarjetas: 2, controles: 5 },
    ])
  })

  it('un tesorero recibe notFound()', async () => {
    requireSuperAdminPage.mockRejectedValue(new Error('NOT_FOUND'))
    await expect(AdminPage()).rejects.toThrow('NOT_FOUND')
    expect(listMetricas).not.toHaveBeenCalled()
  })

  it('cobranza se redirige a su página', async () => {
    requireConsolaPage.mockResolvedValue({ id: 'u1', rol: 'cobranza' })
    await expect(AdminPage()).rejects.toThrow('REDIRECT /admin/cobranza')
    expect(listMetricas).not.toHaveBeenCalled()
  })

  it('muestra el encabezado y las métricas', async () => {
    render(await AdminPage())
    expect(screen.getByRole('heading', { name: 'Inicio' })).toBeInTheDocument()
    expect(screen.getByText('Resumen de la plataforma.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Lago' })).toBeInTheDocument()
    expect(screen.getByText('Controles de acceso')).toBeInTheDocument()
  })

  it('el inicio ya no muestra la tarifa de Stripe', async () => {
    render(await AdminPage())
    expect(screen.queryByText('Tarifa de Stripe')).not.toBeInTheDocument()
  })
})
