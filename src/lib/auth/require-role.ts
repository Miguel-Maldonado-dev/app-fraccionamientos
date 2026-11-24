import { estadoAcceso, getCurrentUser, getTenantContext, type CurrentUser } from '@/lib/auth/tenant-context'
import { COBRANZA, SOPORTE, SUPER_ADMIN, type RoleName } from '@/lib/constants'

export class AuthorizationError extends Error {
  readonly code: 'NO_SESSION' | 'FORBIDDEN'

  constructor(code: 'NO_SESSION' | 'FORBIDDEN') {
    super(code === 'NO_SESSION' ? 'Sin sesión o usuario inactivo.' : 'Rol no autorizado.')
    this.name = 'AuthorizationError'
    this.code = code
  }
}

export function hasRole(user: CurrentUser | null, roles: RoleName[]): boolean {
  return user?.roleName != null && roles.includes(user.roleName)
}

/** Exige una sesión con usuario activo; lanza `AuthorizationError('NO_SESSION')` si no la hay. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser()
  if (!user || !user.isActive) throw new AuthorizationError('NO_SESSION')
  return user
}

/** Exige un usuario activo con alguno de los roles; lanza `AuthorizationError('FORBIDDEN')` si no. */
export async function requireRole(...roles: RoleName[]): Promise<CurrentUser> {
  const user = await requireUser()
  if (!hasRole(user, roles)) throw new AuthorizationError('FORBIDDEN')
  return user
}

/**
 * Exige un usuario activo de la plataforma con acceso a la operación (super admin o soporte; cobranza no). Sin sesión lanza `AuthorizationError('NO_SESSION')`;
 * con cualquier otro estado (incluido un super admin inactivo) lanza `AuthorizationError('FORBIDDEN')`.
 */
export async function requireSuperAdmin(): Promise<{ id: string; email: string }> {
  const ctx = await getTenantContext()
  if (!ctx) throw new AuthorizationError('NO_SESSION')
  if (estadoAcceso(ctx) !== 'super_admin' || (ctx.perfil?.rol !== SUPER_ADMIN && ctx.perfil?.rol !== SOPORTE)) {
    throw new AuthorizationError('FORBIDDEN')
  }
  return { id: ctx.userId, email: ctx.email }
}

/** Cobranza de la plataforma: super admin o cobranza (soporte no). */
export async function requireCobranza(): Promise<{ id: string; email: string }> {
  const ctx = await getTenantContext()
  if (!ctx) throw new AuthorizationError('NO_SESSION')
  if (estadoAcceso(ctx) !== 'super_admin' || (ctx.perfil?.rol !== SUPER_ADMIN && ctx.perfil?.rol !== COBRANZA)) {
    throw new AuthorizationError('FORBIDDEN')
  }
  return { id: ctx.userId, email: ctx.email }
}

/** Solo el super admin (no soporte): administra a los usuarios de la consola. */
export async function requireSuperAdminEstricto(): Promise<{ id: string; email: string }> {
  const ctx = await getTenantContext()
  if (!ctx) throw new AuthorizationError('NO_SESSION')
  if (estadoAcceso(ctx) !== 'super_admin' || ctx.perfil?.rol !== SUPER_ADMIN) throw new AuthorizationError('FORBIDDEN')
  return { id: ctx.userId, email: ctx.email }
}
