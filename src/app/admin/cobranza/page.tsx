import { PageHeader } from '@/components/page-header'
import { generarCuotasPlataforma } from '@/features/cobranza/actions'
import { CobranzaView } from '@/features/cobranza/components/cobranza-view'
import { cobradoDelMes, extrasDelMes, listResumenCobranza } from '@/features/cobranza/queries'
import { requireCobranzaPage } from '@/lib/auth/require-super-admin-page'
import { currentPeriod } from '@/lib/dates'
import { createClient } from '@/lib/supabase/server'

/** Cobranza de la plataforma (super admin y cobranza; soporte y el resto reciben 404). */
export default async function CobranzaPage() {
  await requireCobranzaPage()
  const supabase = await createClient()
  const periodo = currentPeriod()
  const [rows, cobrado, extras] = await Promise.all([
    listResumenCobranza(supabase),
    cobradoDelMes(supabase, periodo.anio, periodo.mes),
    extrasDelMes(supabase, periodo.anio, periodo.mes),
  ])
  return (
    <div className="space-y-6">
      <PageHeader
        title="Cobranza"
        description="Mensualidades de los fraccionamientos por la póliza de soporte y uso de la plataforma."
        breadcrumbs={[{ label: 'Cobranza' }]}
        homeHref="/admin"
      />
      <CobranzaView rows={rows} cobradoMes={cobrado} extrasMes={extras} periodo={periodo} generar={generarCuotasPlataforma} />
    </div>
  )
}
