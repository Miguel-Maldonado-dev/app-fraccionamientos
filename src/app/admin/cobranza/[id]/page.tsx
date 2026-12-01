import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import {
  actualizarMensualidad,
  cancelarCuotaPlataforma,
  crearCuotaPlataforma,
  eliminarCuotaPlataforma,
  eliminarPagoExtraPlataforma,
  eliminarPagoPlataforma,
  reactivarCuotaPlataforma,
  registrarPagoExtraPlataforma,
  registrarPagoPlataforma,
} from '@/features/cobranza/actions'
import { CobranzaDetalleView } from '@/features/cobranza/components/cobranza-detalle-view'
import { listCuotasPlataforma, listPagosExtraPlataforma, listResumenCobranza } from '@/features/cobranza/queries'
import { listMetodosPago } from '@/features/pagos/queries'
import { metodosManuales } from '@/features/pagos/metodos'
import { requireCobranzaPage } from '@/lib/auth/require-super-admin-page'
import { getTenantContext } from '@/lib/auth/tenant-context'
import { SUPER_ADMIN } from '@/lib/constants'
import { todayISO } from '@/lib/dates'
import { parseRouteId } from '@/lib/route-id'
import { createClient } from '@/lib/supabase/server'

export default async function CobranzaDetallePage({ params }: { params: Promise<{ id: string }> }) {
  await requireCobranzaPage()
  // Solo el super admin elimina pagos ya aplicados, cuotas canceladas y pagos extra; cobranza no ve las opciones.
  const esSuperAdmin = (await getTenantContext())?.perfil?.rol === SUPER_ADMIN
  const id = parseRouteId((await params).id)
  if (id === null) notFound()
  const supabase = await createClient()
  const [[fraccionamiento], cuotas, pagosExtra, metodos] = await Promise.all([
    listResumenCobranza(supabase, id),
    listCuotasPlataforma(supabase, id),
    listPagosExtraPlataforma(supabase, id),
    listMetodosPago(supabase).then(metodosManuales),
  ])
  if (!fraccionamiento) notFound()

  return (
    <div className="space-y-6">
      <PageHeader
        title={fraccionamiento.nombre}
        description="Cobranza de la póliza de soporte y uso de la plataforma."
        breadcrumbs={[{ label: 'Cobranza', href: '/admin/cobranza' }, { label: fraccionamiento.nombre }]}
        homeHref="/admin"
      />
      <CobranzaDetalleView
        fraccionamiento={fraccionamiento}
        cuotas={cuotas}
        pagosExtra={pagosExtra}
        metodos={metodos.map((m) => ({ id: m.id, name: m.name }))}
        hoy={todayISO()}
        acciones={{
          guardarMensualidad: esSuperAdmin ? actualizarMensualidad : undefined,
          registrarPago: registrarPagoPlataforma,
          eliminarPago: esSuperAdmin ? eliminarPagoPlataforma : undefined,
          cancelar: cancelarCuotaPlataforma,
          reactivar: reactivarCuotaPlataforma,
          crearCuota: crearCuotaPlataforma,
          eliminarCuota: esSuperAdmin ? eliminarCuotaPlataforma : undefined,
          pagosExtra: {
            registrar: registrarPagoExtraPlataforma,
            eliminar: esSuperAdmin ? eliminarPagoExtraPlataforma : undefined,
          },
        }}
      />
    </div>
  )
}
