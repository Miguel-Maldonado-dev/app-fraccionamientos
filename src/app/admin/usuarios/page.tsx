import { PageHeader } from '@/components/page-header'
import {
  actualizarUsuarioConsola,
  cambiarEstadoUsuarioConsola,
  crearUsuarioConsola,
  restablecerPasswordConsola,
} from '@/features/consola-usuarios/actions'
import { UsuariosConsolaView } from '@/features/consola-usuarios/components/usuarios-consola-view'
import { listUsuariosConsola } from '@/features/consola-usuarios/queries'
import { requireSuperAdminEstrictoPage } from '@/lib/auth/require-super-admin-page'
import { createClient } from '@/lib/supabase/server'

/** Usuarios de la consola (super admin y soporte). Solo el super admin; soporte recibe 404. */
export default async function UsuariosConsolaPage() {
  const yo = await requireSuperAdminEstrictoPage()
  const rows = await listUsuariosConsola(await createClient())
  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuarios de consola"
        description="Super admins, soporte y cobranza con acceso a la consola de la plataforma."
        breadcrumbs={[{ label: 'Usuarios de consola' }]}
        homeHref="/admin"
      />
      <UsuariosConsolaView
        rows={rows}
        usuarioActualId={yo.id}
        acciones={{
          crear: crearUsuarioConsola,
          actualizar: actualizarUsuarioConsola,
          cambiarEstado: cambiarEstadoUsuarioConsola,
          restablecerPassword: restablecerPasswordConsola,
        }}
      />
    </div>
  )
}
