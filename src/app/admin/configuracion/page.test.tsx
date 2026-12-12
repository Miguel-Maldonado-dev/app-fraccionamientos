import { render, screen } from '@testing-library/react'

const requireSuperAdminEstrictoPage = vi.fn()
vi.mock('@/lib/auth/require-super-admin-page', () => ({
  requireSuperAdminEstrictoPage: () => requireSuperAdminEstrictoPage(),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }))
const obtenerTarifaStripe = vi.fn()
vi.mock('@/features/pagos-en-linea/cuentas', () => ({ obtenerTarifaStripe: (...a: unknown[]) => obtenerTarifaStripe(...a) }))
vi.mock('@/features/pagos-en-linea/cuentas-actions', () => ({ guardarTarifaStripe: vi.fn() }))

import ConfiguracionConsolaPage from './page'

describe('admin configuración', () => {
  beforeEach(() => {
    requireSuperAdminEstrictoPage.mockReset().mockResolvedValue({ id: 'u0' })
    obtenerTarifaStripe.mockReset().mockResolvedValue({ pct: 0.036, fijo: 3 })
  })

  it('el super admin ve la tarifa de Stripe', async () => {
    render(await ConfiguracionConsolaPage())
    expect(screen.getByRole('heading', { name: 'Configuración' })).toBeInTheDocument()
    expect(screen.getByText('Tarifa de Stripe')).toBeInTheDocument()
    expect(screen.getByLabelText('Porcentaje (%)')).toHaveValue('3.6')
  })

  it('soporte y cobranza reciben notFound() sin leer la tarifa', async () => {
    requireSuperAdminEstrictoPage.mockRejectedValue(new Error('NOT_FOUND'))
    await expect(ConfiguracionConsolaPage()).rejects.toThrow('NOT_FOUND')
    expect(obtenerTarifaStripe).not.toHaveBeenCalled()
  })
})
