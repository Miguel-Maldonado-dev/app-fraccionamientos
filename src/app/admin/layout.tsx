import { AppBar } from '@/components/layout/app-bar'
import { Sidebar } from '@/components/layout/sidebar'
import type { ShellUser } from '@/components/layout/sidebar-content'
import { requireConsolaPage } from '@/lib/auth/require-super-admin-page'
import { esRolPlataforma, getTenantContext } from '@/lib/auth/tenant-context'

/**
 * Consola de la plataforma: cualquier otro estado responde 404 para no revelar la ruta. Cada página
 * vuelve a exigir su rol (operación: super admin o soporte; cobranza: super admin o cobranza).
 */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireConsolaPage()
  const ctx = await getTenantContext()

  // Solo datos serializables cruzan al cliente; el menú de consola se resuelve allí por `variante`.
  const shellUser: ShellUser = {
    userName: ctx?.perfil?.nombre ?? 'Consola',
    roleName: null,
    fraccionamientoNombre: '',
    variante: 'plataforma',
    rolPlataforma: ctx?.perfil && esRolPlataforma(ctx.perfil.rol) ? ctx.perfil.rol : null,
  }

  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar user={shellUser} />
      <div className="flex min-w-0 flex-1 flex-col">
        <AppBar user={shellUser} />
        <main className="isolate mx-auto w-full max-w-[1400px] p-4 md:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  )
}
