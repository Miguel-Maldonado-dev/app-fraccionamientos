import { notFound } from 'next/navigation'
import { AuthorizationError, requireRole } from '@/lib/auth/require-role'
import type { CurrentUser } from '@/lib/auth/tenant-context'
import type { RoleName } from '@/lib/constants'

/**
 * Guardia de servidor para páginas del fraccionamiento: exige un usuario activo con alguno de los
 * roles; cualquier otro (sin sesión, inactivo u otro rol, p. ej. vigilancia) recibe 404.
 */
export async function requireRolePage(roles: RoleName[]): Promise<CurrentUser> {
  try {
    return await requireRole(...roles)
  } catch (e) {
    if (e instanceof AuthorizationError) notFound()
    throw e
  }
}
