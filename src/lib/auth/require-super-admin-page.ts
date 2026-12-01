import { notFound } from 'next/navigation'
import { estadoAcceso, getTenantContext } from '@/lib/auth/tenant-context'
import { COBRANZA, SOPORTE, SUPER_ADMIN, type RolPlataforma } from '@/lib/constants'

/** Rol de consola del usuario actual, o null si no es un usuario activo de la plataforma. */
async function rolConsola(): Promise<{ id: string; rol: RolPlataforma } | null> {
  const ctx = await getTenantContext()
  if (!ctx || estadoAcceso(ctx) !== 'super_admin' || !ctx.perfil) return null
  return { id: ctx.userId, rol: ctx.perfil.rol as RolPlataforma }
}

/** Layout de `/admin`: cualquier usuario activo de la plataforma; los demás reciben 404. */
export async function requireConsolaPage(): Promise<{ id: string; rol: RolPlataforma }> {
  const r = await rolConsola()
  if (!r) notFound()
  return r
}

/** Guardia de las páginas de operación de `/admin` (super admin o soporte); cobranza y el resto, 404. */
export async function requireSuperAdminPage(): Promise<{ id: string; rol: RolPlataforma }> {
  const r = await rolConsola()
  if (!r || (r.rol !== SUPER_ADMIN && r.rol !== SOPORTE)) notFound()
  return r
}

/** Páginas de cobranza de la plataforma: super admin o cobranza; soporte y el resto, 404. */
export async function requireCobranzaPage(): Promise<{ id: string }> {
  const r = await rolConsola()
  if (!r || (r.rol !== SUPER_ADMIN && r.rol !== COBRANZA)) notFound()
  return { id: r.id }
}

/** Páginas solo del super admin (soporte responde 404): usuarios de la consola. */
export async function requireSuperAdminEstrictoPage(): Promise<{ id: string }> {
  const ctx = await getTenantContext()
  if (!ctx || estadoAcceso(ctx) !== 'super_admin' || ctx.perfil?.rol !== SUPER_ADMIN) notFound()
  return { id: ctx.userId }
}
