import { PageHeader } from '@/components/page-header'
import { ResidentesView } from '@/features/residentes/components/residentes-view'
import { listDispositivos, listResidentesConDomicilio } from '@/features/residentes/queries'
import { requireRolePage } from '@/lib/auth/require-role-page'
import { hasRole } from '@/lib/auth/require-role'
import { ROLES, ROLES_CONSULTA, ROLES_GESTION } from '@/lib/constants'
import { listDomiciliosOptions } from '@/features/domicilios/queries'
import { parseRouteId } from '@/lib/route-id'
import { textoParam } from '@/lib/parametros-url'
import { numeroDePagina } from '@/lib/supabase/paginar'
import { createClient } from '@/lib/supabase/server'

export default async function ResidentesPage({
  searchParams,
}: {
  searchParams: Promise<{ domicilio?: string | string[]; q?: string | string[]; pagina?: string | string[] }>
}) {
  const sp = await searchParams
  const raw = Array.isArray(sp.domicilio) ? sp.domicilio[0] : sp.domicilio
  const domicilioId = parseRouteId(raw ?? '') ?? undefined

  const user = await requireRolePage(ROLES_CONSULTA)
  const supabase = await createClient()
  const q = textoParam(sp.q)
  const [options, pagina] = await Promise.all([
    listDomiciliosOptions(supabase),
    listResidentesConDomicilio(supabase, { q, domicilioId }, numeroDePagina(sp.pagina)),
  ])
  const rows = pagina.filas
  // Mismas reglas que el detalle del domicilio: cuenta de la app para administrador y tesorero;
  // desligar dispositivo solo administrador.
  const puedeGestionar = hasRole(user, ROLES_GESTION)
  const dispositivos = puedeGestionar
    ? await listDispositivos(
        supabase,
        rows.flatMap((r) => (r.user_id ? [r.user_id] : [])),
      )
    : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Residentes"
        description="Consulta los residentes del fraccionamiento."
        breadcrumbs={[{ label: 'Residentes' }]}
      />
      <ResidentesView
        pagina={pagina}
        domicilios={options}
        domicilioId={domicilioId}
        accesoApp={puedeGestionar}
        dispositivos={dispositivos}
        puedeDesligar={hasRole(user, [ROLES.ADMINISTRADOR])}
      />
    </div>
  )
}
