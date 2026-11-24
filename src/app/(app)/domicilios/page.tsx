import { PageHeader } from '@/components/page-header'
import { AddDomicilioDialog } from '@/features/domicilios/components/add-domicilio-dialog'
import { DomiciliosView } from '@/features/domicilios/components/domicilios-view'
import { eliminarDomicilio, resumenEliminarDomicilio } from '@/features/domicilios/actions'
import { listConceptosRecurrentes, listDomicilios } from '@/features/domicilios/queries'
import { ROLES } from '@/lib/constants'
import { hasRole } from '@/lib/auth/require-role'
import { getCurrentUser, getTenantContext } from '@/lib/auth/tenant-context'
import { createClient } from '@/lib/supabase/server'

export default async function DomiciliosPage() {
  const supabase = await createClient()
  const [domicilios, conceptos, user, ctx] = await Promise.all([
    listDomicilios(supabase),
    listConceptosRecurrentes(supabase),
    getCurrentUser(),
    getTenantContext(),
  ])
  // El acceso aplicado solo tiene sentido con una instalación de access-core.
  const fid = ctx?.fraccionamiento?.id
  const { data: fracc } = fid
    ? await supabase.from('fraccionamientos').select('instalacion_id').eq('id', fid).maybeSingle()
    : { data: null }
  const conInstalacion = Boolean(fracc?.instalacion_id)
  // Solo el administrador elimina domicilios.
  const acciones = hasRole(user, [ROLES.ADMINISTRADOR])
    ? { eliminar: eliminarDomicilio, cargarResumen: resumenEliminarDomicilio }
    : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Domicilios"
        description="Gestiona los domicilios del fraccionamiento."
        breadcrumbs={[{ label: 'Domicilios' }]}
        actions={<AddDomicilioDialog conceptos={conceptos} />}
      />
      <DomiciliosView rows={domicilios} acciones={acciones} mostrarAcceso={conInstalacion} />
    </div>
  )
}
