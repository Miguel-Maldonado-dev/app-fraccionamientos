import { PageHeader } from '@/components/page-header'
import { SectionCard } from '@/components/section-card'
import { TarifaStripeForm } from '@/features/pagos-en-linea/components/tarifa-stripe-form'
import { obtenerTarifaStripe } from '@/features/pagos-en-linea/cuentas'
import { guardarTarifaStripe } from '@/features/pagos-en-linea/cuentas-actions'
import { requireSuperAdminEstrictoPage } from '@/lib/auth/require-super-admin-page'
import { createClient } from '@/lib/supabase/server'

/** Configuración de la plataforma. Solo el super admin; soporte y cobranza reciben 404. */
export default async function ConfiguracionConsolaPage() {
  await requireSuperAdminEstrictoPage()
  const tarifa = await obtenerTarifaStripe(await createClient())
  return (
    <div className="space-y-6">
      <PageHeader
        title="Configuración"
        description="Ajustes generales de la plataforma."
        breadcrumbs={[{ label: 'Configuración' }]}
        homeHref="/admin"
      />
      <SectionCard title="Tarifa de Stripe" description="Comisión de Stripe que se usa para calcular el cobro de los pagos en línea.">
        <TarifaStripeForm tarifa={tarifa} guardar={guardarTarifaStripe} />
      </SectionCard>
    </div>
  )
}
