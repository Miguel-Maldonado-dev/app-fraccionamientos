import { PageHeader } from '@/components/page-header'
import { MetricasPlataforma } from '@/features/fraccionamientos/components/metricas-plataforma'
import { listMetricasFraccionamientos } from '@/features/fraccionamientos/metricas'
import { redirect } from 'next/navigation'
import { requireConsolaPage, requireSuperAdminPage } from '@/lib/auth/require-super-admin-page'
import { COBRANZA, SUPER_ADMIN } from '@/lib/constants'
import { SectionCard } from '@/components/section-card'
import { guardarTarifaStripe } from '@/features/pagos-en-linea/cuentas-actions'
import { obtenerTarifaStripe } from '@/features/pagos-en-linea/cuentas'
import { TarifaStripeForm } from '@/features/pagos-en-linea/components/tarifa-stripe-form'
import { createClient } from '@/lib/supabase/server'

export default async function AdminPage() {
  // Cobranza no tiene Inicio: su página de llegada es la cobranza.
  const { rol } = await requireConsolaPage()
  if (rol === COBRANZA) redirect('/admin/cobranza')
  await requireSuperAdminPage()
  const supabase = await createClient()
  const [rows, tarifa] = await Promise.all([
    listMetricasFraccionamientos(supabase),
    rol === SUPER_ADMIN ? obtenerTarifaStripe(supabase) : Promise.resolve(null),
  ])

  return (
    <div className="space-y-6">
      <PageHeader title="Inicio" description="Resumen de la plataforma." breadcrumbs={[]} homeHref="/admin" />
      <MetricasPlataforma rows={rows} />
      {tarifa && (
        <SectionCard title="Tarifa de Stripe" description="Comisión de Stripe que se usa para calcular el cobro de los pagos en línea.">
          <TarifaStripeForm tarifa={tarifa} guardar={guardarTarifaStripe} />
        </SectionCard>
      )}
    </div>
  )
}
