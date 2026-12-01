import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { ROLES_CONSULTA } from '@/lib/constants'
import { requireRolePage } from './require-role-page'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
}))

const userWith = (roleName: string, isActive = true) =>
  ({ id: 'u1', email: 'a@b.c', userName: 'Ana', roleName, isActive }) as never

beforeEach(() => {
  vi.clearAllMocks()
})

describe('requireRolePage(ROLES_CONSULTA)', () => {
  it.each(['administrador', 'tesorero', 'comite'])('%s entra', async (rol) => {
    vi.mocked(getCurrentUser).mockResolvedValue(userWith(rol))
    await expect(requireRolePage(ROLES_CONSULTA)).resolves.toMatchObject({ roleName: rol })
  })

  it('vigilancia → notFound()', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(userWith('vigilancia'))
    await expect(requireRolePage(ROLES_CONSULTA)).rejects.toThrow('NOT_FOUND')
  })

  it('sin sesión o inactivo → notFound()', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue(null)
    await expect(requireRolePage(ROLES_CONSULTA)).rejects.toThrow('NOT_FOUND')
    vi.mocked(getCurrentUser).mockResolvedValue(userWith('administrador', false))
    await expect(requireRolePage(ROLES_CONSULTA)).rejects.toThrow('NOT_FOUND')
  })
})
