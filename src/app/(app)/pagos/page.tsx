import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { Button } from '@/components/ui/button'
import { listDomiciliosOptions } from '@/features/domicilios/queries'
import { PagosView } from '@/features/pagos/components/pagos-view'
import { RegistrarPagoExtraDialog } from '@/features/pagos/components/registrar-pago-extra-dialog'
import { leerFiltrosPagos } from '@/features/pagos/filtros'
import { listConceptosExtra, listMetodosPago, opcionesPagos, paginarPagos, resumenPagos } from '@/features/pagos/queries'
import { requireRolePage } from '@/lib/auth/require-role-page'
import { hasRole } from '@/lib/auth/require-role'
import { ROLES_CONSULTA, ROLES_GESTION } from '@/lib/constants'
import { numeroDePagina } from '@/lib/supabase/paginar'
import { createClient } from '@/lib/supabase/server'
import { PagosPorRevisar } from '@/features/pagos-en-linea/components/pagos-por-revisar'
import { listPagosPorRevisar } from '@/features/pagos-en-linea/cuentas'

export default async function PagosPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const user = await requireRolePage(ROLES_CONSULTA)
  const sp = await searchParams
  const filtros = leerFiltrosPagos(sp)
  const supabase = await createClient()
  const [pagina, resumen, opciones, domicilios, conceptos, metodos, porRevisar] = await Promise.all([
    paginarPagos(supabase, filtros, numeroDePagina(sp.pagina)),
    resumenPagos(supabase, filtros),
    opcionesPagos(supabase),
    listDomiciliosOptions(supabase),
    listConceptosExtra(supabase),
    listMetodosPago(supabase),
    // RLS: solo administrador, tesorero y comité ven los intentos de su fraccionamiento.
    listPagosPorRevisar(supabase),
  ])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pagos"
        description="Consulta y administra los pagos del fraccionamiento."
        breadcrumbs={[{ label: 'Pagos' }]}
        actions={
          hasRole(user, ROLES_GESTION) ? (
            <RegistrarPagoExtraDialog
              domicilios={domicilios}
              conceptos={conceptos}
              metodos={metodos}
              trigger={
                <Button>
                  <Plus />
                  Pago Extra
                </Button>
              }
            />
          ) : undefined
        }
      />
      <PagosPorRevisar rows={porRevisar} />
      <PagosView pagina={pagina} resumen={resumen} opciones={opciones} filtros={filtros} />
    </div>
  )
}
