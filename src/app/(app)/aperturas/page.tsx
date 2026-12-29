import { notFound } from 'next/navigation'
import { PageHeader } from '@/components/page-header'
import { abrirDesdeCaseta } from '@/features/aperturas/actions'
import { buscarDomiciliosApertura } from '@/features/aperturas/buscar-domicilios-action'
import { AperturasCaseta } from '@/features/aperturas/components/aperturas-caseta'
import { MSG_SIN_TITULAR } from '@/features/aperturas/motivos'
import { buscarDomiciliosVigilancia } from '@/features/domicilios/vigilancia'
import { listSalidasVigilancia } from '@/features/fraccionamientos/vigilancia-salidas'
import { TablaAperturasVigilancia } from '@/features/vigilancia/components/bitacoras'
import { listAperturasVigilancia } from '@/features/vigilancia/queries'
import { todayISO } from '@/lib/dates'
import { requireRolePage } from '@/lib/auth/require-role-page'
import { ROLES } from '@/lib/constants'
import { createClient } from '@/lib/supabase/server'

export default async function AperturasPage() {
  const user = await requireRolePage([ROLES.VIGILANCIA])
  const fid = user.fraccionamientoId
  if (fid == null) notFound()
  const supabase = await createClient()
  const hoy = todayISO()
  const [salidas, domicilios, { data: fracc }, deHoy] = await Promise.all([
    listSalidasVigilancia(supabase, fid),
    buscarDomiciliosVigilancia(supabase, null),
    supabase.from('fraccionamientos').select('titular_vigilancia_id').eq('id', fid).maybeSingle(),
    // Registros del propio guardia en el día (la consulta valida rol arriba y filtra por usuario).
    listAperturasVigilancia(fid, { desde: hoy, hasta: hoy }, { userId: user.id }),
  ])
  const configurado = Boolean(fracc?.titular_vigilancia_id)

  return (
    <div className="space-y-6">
      <PageHeader
        title="Aperturas"
        description="Abre los accesos del fraccionamiento desde la caseta."
        breadcrumbs={[{ label: 'Aperturas' }]}
      />
      {configurado ? (
        <AperturasCaseta
          salidas={salidas}
          domicilios={domicilios.map((d) => ({
            id: d.domicilioId,
            direccion: d.direccion,
            residente: d.residentePrincipal,
            esServicio: d.esServicio,
          }))}
          abrir={abrirDesdeCaseta}
          buscarDomicilios={buscarDomiciliosApertura}
        />
      ) : (
        <p role="alert" className="rounded-xl border border-warning/40 bg-warning-light p-4 text-sm text-warning-foreground">
          {MSG_SIN_TITULAR}
        </p>
      )}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-brand-navy">Aperturas de hoy</h2>
        <TablaAperturasVigilancia
          filas={deHoy.filas}
          conGuardia={false}
          titulo="Aperturas de hoy"
          vacio="Aún no hay aperturas hoy."
        />
      </section>
    </div>
  )
}
