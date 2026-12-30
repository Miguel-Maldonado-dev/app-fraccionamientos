import { PageHeader } from '@/components/page-header'
import { listarPerfilesDe } from '@/features/catalogos/access-core'
import { CrearCuentaServicioDialog } from '@/features/domicilios/components/crear-cuenta-servicio-dialog'
import { AddDomicilioDialog } from '@/features/domicilios/components/add-domicilio-dialog'
import { DomiciliosGestionView } from '@/features/domicilios/components/domicilios-gestion-view'
import { ACCESO_OPTIONS, SIN_TIPO_CUOTA, vistaDe } from '@/features/domicilios/components/domicilios-filters'
import { DomiciliosVigilanciaView } from '@/features/domicilios/components/domicilios-vigilancia-view'
import { listDomiciliosVigilancia } from '@/features/domicilios/vigilancia'
import { verTelefonoVigilancia } from '@/features/domicilios/vigilancia-actions'
import { eliminarDomicilio, resumenEliminarDomicilio } from '@/features/domicilios/actions'
import {
  listConceptosRecurrentes,
  contarDomiciliosPorVista,
  listDomiciliosPagina,
  resumenDomicilios,
  type FiltrosDomicilios,
} from '@/features/domicilios/queries'
import { ROLES } from '@/lib/constants'
import { hasRole } from '@/lib/auth/require-role'
import { getCurrentUser, getTenantContext } from '@/lib/auth/tenant-context'
import { textoParam } from '@/lib/parametros-url'
import { numeroDePagina } from '@/lib/supabase/paginar'
import { createClient } from '@/lib/supabase/server'

type Param = string | string[] | undefined
type Params = { vista?: Param; q?: Param; estatus?: Param; tipo?: Param; acceso?: Param; pagina?: Param }
const first = (v: Param) => (Array.isArray(v) ? v[0] : v)
const ESTATUS = ['Al corriente', 'Moroso']

export default async function DomiciliosPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getCurrentUser()
  // Vigilancia no lee residentes ni cuotas (RLS 20261206090000): vista restringida por RPC.
  if (hasRole(user, [ROLES.VIGILANCIA])) {
    const sp = await searchParams
    const pagina = await listDomiciliosVigilancia(await createClient(), textoParam(sp.q), numeroDePagina(sp.pagina))
    return (
      <div className="space-y-6">
        <PageHeader
          title="Domicilios"
          description="Ubica los domicilios del fraccionamiento."
          breadcrumbs={[{ label: 'Domicilios' }]}
        />
        <DomiciliosVigilanciaView pagina={pagina} verTelefono={verTelefonoVigilancia} />
      </div>
    )
  }
  const supabase = await createClient()
  const sp = await searchParams
  const [conceptos, ctx] = await Promise.all([listConceptosRecurrentes(supabase), getTenantContext()])
  // El acceso aplicado solo tiene sentido con una instalación de access-core.
  const fid = ctx?.fraccionamiento?.id
  const { data: fracc } = fid
    ? await supabase.from('fraccionamientos').select('instalacion_id').eq('id', fid).maybeSingle()
    : { data: null }
  const conInstalacion = Boolean(fracc?.instalacion_id)

  const tiposCuota = [
    ...[...new Set(conceptos.map((c) => c.nombre))]
      .sort((a, b) => a.localeCompare(b, 'es'))
      .map((n) => ({ value: n, label: n })),
    { value: SIN_TIPO_CUOTA, label: 'Sin asignar' },
  ]
  // Valores fuera de las opciones se ignoran (la URL puede venir editada a mano).
  const estatus = first(sp.estatus) ?? null
  const tipo = first(sp.tipo) ?? null
  const acceso = first(sp.acceso) ?? null
  const filtros: FiltrosDomicilios = {
    vista: vistaDe(first(sp.vista)),
    q: textoParam(sp.q),
    estatus: estatus && ESTATUS.includes(estatus) ? estatus : null,
    tipoCuota: tipo && tiposCuota.some((t) => t.value === tipo) ? tipo : null,
    acceso: conInstalacion && acceso && ACCESO_OPTIONS.some((o) => o.value === acceso) ? acceso : null,
  }
  const [pagina, resumen, conteos] = await Promise.all([
    listDomiciliosPagina(supabase, filtros, numeroDePagina(sp.pagina)),
    resumenDomicilios(supabase, filtros),
    fid ? contarDomiciliosPorVista(supabase, fid) : undefined,
  ])
  // Solo el administrador da de alta y elimina domicilios (el servidor tampoco lo permite a otros roles).
  const esAdministrador = hasRole(user, [ROLES.ADMINISTRADOR])
  const perfilesServicio =
    esAdministrador && fracc?.instalacion_id ? await listarPerfilesDe(fracc.instalacion_id) : null
  const acciones = esAdministrador ? { eliminar: eliminarDomicilio, cargarResumen: resumenEliminarDomicilio } : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Domicilios"
        description="Gestiona los domicilios del fraccionamiento."
        breadcrumbs={[{ label: 'Domicilios' }]}
        actions={
          esAdministrador ? (
            <div className="flex flex-wrap items-start gap-2">
              <CrearCuentaServicioDialog perfiles={perfilesServicio} />
              <AddDomicilioDialog conceptos={conceptos} />
            </div>
          ) : undefined
        }
      />
      <DomiciliosGestionView
        pagina={pagina}
        resumen={resumen}
        filtros={filtros}
        tiposCuota={tiposCuota}
        acciones={acciones}
        mostrarAcceso={conInstalacion}
        conteos={conteos}
      />
    </div>
  )
}
