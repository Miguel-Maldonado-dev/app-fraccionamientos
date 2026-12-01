import { notFound } from 'next/navigation'
import type { TenantContext } from '@/lib/auth/tenant-context'

const getTenantContext = vi.fn()
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/tenant-context')>()),
  getTenantContext: () => getTenantContext(),
}))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
}))

import {
  requireCobranzaPage,
  requireConsolaPage,
  requireSuperAdminEstrictoPage,
  requireSuperAdminPage,
} from './require-super-admin-page'

const SUPER: TenantContext = {
  userId: 'u0',
  email: 'root@plataforma.mx',
  perfil: { nombre: 'Root', email: 'root@plataforma.mx', rol: 'super_admin', activo: true, fraccionamientoId: null },
  fraccionamiento: null,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('requireSuperAdminPage', () => {
  it('tesorero → notFound()', async () => {
    getTenantContext.mockResolvedValue({
      ...SUPER,
      perfil: { ...SUPER.perfil!, rol: 'tesorero', fraccionamientoId: 7 },
      fraccionamiento: { id: 7, nombre: 'Fracc Demo' },
    })
    await expect(requireSuperAdminPage()).rejects.toThrow('NOT_FOUND')
  })

  it('sin sesión → notFound()', async () => {
    getTenantContext.mockResolvedValue(null)
    await expect(requireSuperAdminPage()).rejects.toThrow('NOT_FOUND')
  })

  it('super admin inactivo → notFound()', async () => {
    getTenantContext.mockResolvedValue({ ...SUPER, perfil: { ...SUPER.perfil!, activo: false } })
    await expect(requireSuperAdminPage()).rejects.toThrow('NOT_FOUND')
  })

  it('super admin activo continúa', async () => {
    getTenantContext.mockResolvedValue(SUPER)
    await expect(requireSuperAdminPage()).resolves.toMatchObject({ rol: 'super_admin' })
    expect(notFound).not.toHaveBeenCalled()
  })
})

describe('soporte', () => {
  const SOPORTE: TenantContext = { ...SUPER, userId: 'u9', perfil: { ...SUPER.perfil!, rol: 'soporte' } }

  it('entra a la consola', async () => {
    getTenantContext.mockResolvedValue(SOPORTE)
    await expect(requireSuperAdminPage()).resolves.toMatchObject({ rol: 'soporte' })
  })

  it('no entra a Usuarios de consola (404); el super admin sí', async () => {
    getTenantContext.mockResolvedValue(SOPORTE)
    await expect(requireSuperAdminEstrictoPage()).rejects.toThrow('NOT_FOUND')
    getTenantContext.mockResolvedValue(SUPER)
    await expect(requireSuperAdminEstrictoPage()).resolves.toEqual({ id: 'u0' })
  })
})

describe('cobranza', () => {
  const COBRANZA: TenantContext = { ...SUPER, userId: 'u8', perfil: { ...SUPER.perfil!, rol: 'cobranza' } }
  const SOPORTE: TenantContext = { ...SUPER, userId: 'u9', perfil: { ...SUPER.perfil!, rol: 'soporte' } }

  it('entra al layout de la consola pero no a las páginas de operación', async () => {
    getTenantContext.mockResolvedValue(COBRANZA)
    await expect(requireConsolaPage()).resolves.toEqual({ id: 'u8', rol: 'cobranza' })
    await expect(requireSuperAdminPage()).rejects.toThrow('NOT_FOUND')
    await expect(requireSuperAdminEstrictoPage()).rejects.toThrow('NOT_FOUND')
  })

  it('cobranza y super admin entran a la cobranza; soporte y tesorero no', async () => {
    getTenantContext.mockResolvedValue(COBRANZA)
    await expect(requireCobranzaPage()).resolves.toEqual({ id: 'u8' })
    getTenantContext.mockResolvedValue(SUPER)
    await expect(requireCobranzaPage()).resolves.toEqual({ id: 'u0' })
    getTenantContext.mockResolvedValue(SOPORTE)
    await expect(requireCobranzaPage()).rejects.toThrow('NOT_FOUND')
    getTenantContext.mockResolvedValue({
      ...SUPER,
      perfil: { ...SUPER.perfil!, rol: 'tesorero', fraccionamientoId: 7 },
      fraccionamiento: { id: 7, nombre: 'F' },
    })
    await expect(requireCobranzaPage()).rejects.toThrow('NOT_FOUND')
  })
})
