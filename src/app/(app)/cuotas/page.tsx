import { PageHeader } from '@/components/page-header'
import { CuotasView } from '@/features/cuotas/components/cuotas-view'
import { GenerarCuotasDialog } from '@/features/cuotas/components/generar-cuotas-dialog'
import { listAnios, listCuotasPeriodo, listEstatus, listMeses, resumenCuotasPeriodo } from '@/features/cuotas/queries'
import { conGracia } from '@/features/cuotas/estatus'
import { periodoSchema } from '@/features/cuotas/schemas'
import { requireRolePage } from '@/lib/auth/require-role-page'
import { hasRole } from '@/lib/auth/require-role'
import { ROLES_CONSULTA, ROLES_GESTION } from '@/lib/constants'
import { currentPeriod } from '@/lib/dates'
import { textoParam } from '@/lib/parametros-url'
import { numeroDePagina } from '@/lib/supabase/paginar'
import { createClient } from '@/lib/supabase/server'

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function CuotasPage({
  searchParams,
}: {
  searchParams: Promise<{
    anio?: string | string[]
    mes?: string | string[]
    estatus?: string | string[]
    q?: string | string[]
    pagina?: string | string[]
  }>
}) {
  const sp = await searchParams
  const parsed = periodoSchema.safeParse({
    anio: Array.isArray(sp.anio) ? sp.anio[0] : sp.anio,
    mes: Array.isArray(sp.mes) ? sp.mes[0] : sp.mes,
  })
  const { anio, mes } = parsed.success ? parsed.data : currentPeriod()

  const user = await requireRolePage(ROLES_CONSULTA)
  const supabase = await createClient()
  const [anios, meses, estatusStored] = await Promise.all([
    listAnios(supabase),
    listMeses(supabase),
    listEstatus(supabase),
  ])
  const estatusOptions = conGracia(estatusStored)
  // Solo estatus del catálogo (más 'En gracia'); cualquier otro valor en la URL se ignora.
  const estatusUrl = first(sp.estatus) ?? null
  const estatus = estatusUrl && estatusOptions.includes(estatusUrl) ? estatusUrl : null
  const filtros = { anio, mes, estatus, q: textoParam(sp.q) }
  const [pagina, resumen] = await Promise.all([
    listCuotasPeriodo(supabase, filtros, numeroDePagina(sp.pagina)),
    resumenCuotasPeriodo(supabase, filtros),
  ])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cuotas"
        description="Gestiona las cuotas de mantenimiento del fraccionamiento."
        breadcrumbs={[{ label: 'Cuotas' }]}
        actions={hasRole(user, ROLES_GESTION) && <GenerarCuotasDialog anios={anios} meses={meses} />}
      />
      <CuotasView
        pagina={pagina}
        resumen={resumen}
        anios={anios}
        meses={meses}
        anio={anio}
        mes={mes}
        estatus={estatus}
        estatusOptions={estatusOptions}
      />
    </div>
  )
}
