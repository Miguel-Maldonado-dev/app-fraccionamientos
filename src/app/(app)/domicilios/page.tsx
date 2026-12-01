import { PageHeader } from '@/components/page-header'
import { AddDomicilioDialog } from '@/features/domicilios/components/add-domicilio-dialog'
import { DomiciliosView } from '@/features/domicilios/components/domicilios-view'
import { DomiciliosVigilanciaView } from '@/features/domicilios/components/domicilios-vigilancia-view'
import { listDomiciliosVigilancia } from '@/features/domicilios/vigilancia'
import { verTelefonoVigilancia } from '@/features/domicilios/vigilancia-actions'
import { eliminarDomicilio, resumenEliminarDomicilio } from '@/features/domicilios/actions'
import { listConceptosRecurrentes, listDomicilios } from '@/features/domicilios/queries'
import { ROLES } from '@/lib/constants'
import { hasRole } from '@/lib/auth/require-role'
import { getCurrentUser, getTenantContext } from '@/lib/auth/tenant-context'
import { createClient } from '@/lib/supabase/server'

export default async function DomiciliosPage() {
  const user = await getCurrentUser()
  // Vigilancia no lee residentes ni cuotas (RLS 20261206090000): vista restringida por RPC.
  if (hasRole(user, [ROLES.VIGILANCIA])) {
    const rows = await listDomiciliosVigilancia(await createClient())
    return (
      <div className="space-y-6">
        <PageHeader
          title="Domicilios"
          description="Ubica los domicilios del fraccionamiento."
          breadcrumbs={[{ label: 'Domicilios' }]}
        />
        <DomiciliosVigilanciaView rows={rows} verTelefono={verTelefonoVigilancia} />
      </div>
    )
  }
  const supabase = await createClient()
  const [domicilios, conceptos, ctx] = await Promise.all([
    listDomicilios(supabase),
    listConceptosRecurrentes(supabase),
    getTenantContext(),
  ])
  // El acceso aplicado solo tiene sentido con una instalación de access-core.
  const fid = ctx?.fraccionamiento?.id
  const { data: fracc } = fid
    ? await supabase.from('fraccionamientos').select('instalacion_id').eq('id', fid).maybeSingle()
    : { data: null }
  const conInstalacion = Boolean(fracc?.instalacion_id)
  // Solo el administrador da de alta y elimina domicilios (el servidor tampoco lo permite a otros roles).
  const esAdministrador = hasRole(user, [ROLES.ADMINISTRADOR])
  const acciones = esAdministrador ? { eliminar: eliminarDomicilio, cargarResumen: resumenEliminarDomicilio } : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Domicilios"
        description="Gestiona los domicilios del fraccionamiento."
        breadcrumbs={[{ label: 'Domicilios' }]}
        actions={esAdministrador ? <AddDomicilioDialog conceptos={conceptos} /> : undefined}
      />
      <DomiciliosView rows={domicilios} acciones={acciones} mostrarAcceso={conInstalacion} />
    </div>
  )
}
