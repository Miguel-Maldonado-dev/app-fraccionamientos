import { hasRole } from '@/lib/auth/require-role'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { ROLES } from '@/lib/constants'
import { PageHeader } from '@/components/page-header'
import { EstadoCuotas } from '@/features/dashboard/components/estado-cuotas'
import { ResumenCards } from '@/features/dashboard/components/resumen-cards'
import { ResumenMeses } from '@/features/dashboard/components/resumen-mensual'
import { UltimosMovimientos } from '@/features/dashboard/components/ultimos-movimientos'
import { getResumenFinanciero } from '@/features/dashboard/queries'
import { listDomicilios } from '@/features/domicilios/queries'
import { listMovimientos } from '@/features/movimientos/queries'
import { createClient } from '@/lib/supabase/server'
import { InicioVigilancia } from '@/features/vigilancia/components/inicio-vigilancia'
import { listAperturasVigilancia, pasesQrVigentesHoy } from '@/features/vigilancia/queries'
import { todayISO } from '@/lib/dates'

export default async function DashboardPage() {
  // Inicio de vigilancia sin datos financieros (spec 2026-11-30 §4.5).
  const user = await getCurrentUser()
  if (hasRole(user, [ROLES.VIGILANCIA])) {
    const fid = user!.fraccionamientoId
    const hoy = todayISO()
    const [mias, pases] = await Promise.all([
      fid != null
        ? listAperturasVigilancia(fid, { desde: hoy, hasta: hoy }, { userId: user!.id, limite: 5 })
        : { filas: [], total: 0 },
      fid != null ? pasesQrVigentesHoy(fid) : ({ ok: false } as const),
    ])
    return (
      <div className="space-y-6">
        <PageHeader title="Inicio" description="Caseta de vigilancia." breadcrumbs={[]} />
        <InicioVigilancia aperturas={mias.filas} totalAperturas={mias.total} pases={pases} />
      </div>
    )
  }
  const supabase = await createClient()
  const [resumen, movimientos, domicilios] = await Promise.all([
    getResumenFinanciero(supabase),
    listMovimientos(supabase),
    listDomicilios(supabase),
  ])
  return (
    <div className="space-y-6">
      <PageHeader title="Inicio" description="Resumen general del fraccionamiento." breadcrumbs={[]} />
      <ResumenCards resumen={resumen} totalUnidades={domicilios.length} />
      <ResumenMeses resumen={resumen} />
      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <UltimosMovimientos rows={movimientos.slice(0, 5)} />
        <EstadoCuotas rows={domicilios} />
      </div>
    </div>
  )
}
