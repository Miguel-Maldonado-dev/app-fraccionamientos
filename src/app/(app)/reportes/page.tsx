import { PagosEnLineaTab } from '@/features/reportes/components/pagos-en-linea-tab'
import { PagosUsuarioTab } from '@/features/reportes/components/pagos-usuario-tab'
import { ReportesTabs } from '@/features/reportes/components/reportes-tabs'
import { PageHeader } from '@/components/page-header'
import { TabsContent } from '@/components/ui/tabs'
import { requireRolePage } from '@/lib/auth/require-role-page'
import { ROLES_CONSULTA } from '@/lib/constants'

const TABS = ['usuario', 'en-linea'] as const

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

export default async function ReportesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  await requireRolePage(ROLES_CONSULTA)
  const sp = await searchParams
  const t = first(sp.tab)
  const tab = TABS.find((x) => x === t) ?? 'usuario'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reportes"
        description="Consulta y genera reportes del fraccionamiento."
        breadcrumbs={[{ label: 'Reportes' }]}
      />
      <ReportesTabs tab={tab}>
        <TabsContent value="usuario">
          {tab === 'usuario' && (
            <PagosUsuarioTab
              usuario={first(sp.usuario)}
              inicio={first(sp.inicio)}
              fin={first(sp.fin)}
              metodo={first(sp.metodo)}
            />
          )}
        </TabsContent>
        <TabsContent value="en-linea">
          {tab === 'en-linea' && <PagosEnLineaTab inicio={first(sp.inicio)} fin={first(sp.fin)} />}
        </TabsContent>
      </ReportesTabs>
    </div>
  )
}
