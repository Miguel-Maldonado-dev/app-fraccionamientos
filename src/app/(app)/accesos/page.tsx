import { notFound } from 'next/navigation'
import type { ReactNode } from 'react'
import { PageHeader } from '@/components/page-header'
import { AccesosVistas } from '@/features/registros-acceso/components/accesos-vistas'
import { RegistrosTab } from '@/features/registros-acceso/components/registros-tab'
import { vistaAccesos } from '@/features/registros-acceso/vistas'
import { PanelSincronizacion } from '@/features/sincronizacion/components/panel-sincronizacion'
import { procesarAhora, reintentarTarea } from '@/features/sincronizacion/actions'
import { instalacionDe } from '@/features/sincronizacion/cola'
import { estadoTareaParam } from '@/features/sincronizacion/filtros'
import { listTareasAbiertas, resumenSincronizacion } from '@/features/sincronizacion/queries'
import { numeroDePagina } from '@/lib/supabase/paginar'
import { AuthorizationError, hasRole, requireRole } from '@/lib/auth/require-role'
import { ROLES } from '@/lib/constants'
import { createClient } from '@/lib/supabase/server'
import { leerFiltros } from '@/features/registros-acceso/filtros'
import { todayISO } from '@/lib/dates'
import { FiltroFechas, TablaAperturasVigilancia, TablaConsultasTelefono } from '@/features/vigilancia/components/bitacoras'
import { listAperturasVigilancia, listConsultasTelefono } from '@/features/vigilancia/queries'
import { LIMITE_BITACORA, MSG_BITACORA_TRUNCADA } from '@/features/vigilancia/limites'

type SearchParams = Record<string, string | string[] | undefined>

/** Bitácoras de vigilancia (spec 2026-11-30 §4.6), solo administrador; `fid` es su fraccionamiento. */
async function bitacoraVigilancia(fid: number | null, vista: 'aperturas' | 'consultas', sp: SearchParams) {
  const { filtros, error } = leerFiltros(sp, todayISO())
  const rango = { desde: filtros.desde, hasta: filtros.hasta }
  let tabla: ReactNode = null
  let truncado = false
  if (fid != null && vista === 'aperturas') {
    const { filas, total } = await listAperturasVigilancia(fid, rango)
    truncado = filas.length >= LIMITE_BITACORA || total > filas.length
    tabla = <TablaAperturasVigilancia filas={filas} />
  } else if (fid != null) {
    const filas = await listConsultasTelefono(fid, rango)
    truncado = filas.length >= LIMITE_BITACORA
    tabla = <TablaConsultasTelefono filas={filas} />
  }
  return (
    <div className="space-y-4">
      <FiltroFechas desde={rango.desde} hasta={rango.hasta} basePath="/accesos" fijos={{ vista }} error={error} />
      {truncado ? (
        <p role="status" className="text-sm text-muted-foreground">
          {MSG_BITACORA_TRUNCADA}
        </p>
      ) : null}
      {tabla}
    </div>
  )
}

async function panelSincronizacion(sp: SearchParams) {
  const supabase = await createClient()
  const [instalacion, resumen, tareas] = await Promise.all([
    instalacionDe(supabase, null),
    resumenSincronizacion(supabase, null),
    listTareasAbiertas(supabase, null, { estado: estadoTareaParam(sp.estadoTarea), pagina: numeroDePagina(sp.pagina) }),
  ])
  return (
    <PanelSincronizacion
      resumen={resumen}
      tareas={tareas.filas}
      paginacion={tareas}
      acciones={{ procesar: procesarAhora, reintentar: reintentarTarea }}
      tieneInstalacion={instalacion !== null}
    />
  )
}

export default async function AccesosPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  let user
  try {
    user = await requireRole(ROLES.ADMINISTRADOR, ROLES.TESORERO)
  } catch (e) {
    if (e instanceof AuthorizationError) notFound()
    throw e
  }
  const esAdministrador = hasRole(user, [ROLES.ADMINISTRADOR])
  const sp = await searchParams
  const vista = esAdministrador ? vistaAccesos(sp.vista) : 'sincronizacion'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accesos"
        description={
          esAdministrador
            ? 'Registros de entradas y salidas de los paneles, y estado de la sincronización con access-core.'
            : 'Estado de la sincronización de domicilios, tarjetas, controles y PIN con access-core.'
        }
        breadcrumbs={[{ label: 'Accesos' }]}
      />
      {esAdministrador ? (
        <AccesosVistas vista={vista}>
          {vista === 'registros' ? (
            await RegistrosTab({
              fraccionamientoId: null,
              searchParams: sp,
              basePath: '/accesos',
              fijos: { vista: 'registros' },
            })
          ) : vista === 'aperturas' || vista === 'consultas' ? (
            await bitacoraVigilancia(user.fraccionamientoId, vista, sp)
          ) : (
            await panelSincronizacion(sp)
          )}
        </AccesosVistas>
      ) : (
        await panelSincronizacion(sp)
      )}
    </div>
  )
}
