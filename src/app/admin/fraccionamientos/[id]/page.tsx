import { CatalogoSection } from '@/features/catalogos/components/catalogo-section'
import { notFound } from 'next/navigation'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/page-header'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import { TabsContent } from '@/components/ui/tabs'
import { CrearCuentaServicioDialog } from '@/features/domicilios/components/crear-cuenta-servicio-dialog'
import { AddDomicilioDialog } from '@/features/domicilios/components/add-domicilio-dialog'
import { msgTopeDomicilios } from '@/features/fraccionamientos/limites'
import { DomiciliosView } from '@/features/domicilios/components/domicilios-view'
import { listDomiciliosConsola, listTiposCuotaConsola } from '@/features/domicilios/queries'
import { guardarReglasCobroConsola } from '@/features/reglas-cobro/actions'
import { guardarRecargoConsola, guardarTipoCuotaConsola } from '@/features/catalogos/actions'
import { listarPerfilesDe } from '@/features/catalogos/access-core'
import { TiposCuotaSection } from '@/features/catalogos/components/tipos-cuota-section'
import { listMediosHabilitados, listTiposCuota } from '@/features/catalogos/queries'
import { ReglasCobroForm } from '@/features/reglas-cobro/components/reglas-cobro-form'
import { obtenerReglasCobro } from '@/features/reglas-cobro/queries'
import { listConceptosRecargo } from '@/features/cuotas/queries'
import { AccesosVistas } from '@/features/registros-acceso/components/accesos-vistas'
import { RegistrosTab } from '@/features/registros-acceso/components/registros-tab'
import { vistaAccesos, type VistaAccesos } from '@/features/registros-acceso/vistas'

const VISTAS_CONSOLA: readonly VistaAccesos[] = ['registros', 'configuracion', 'sincronizacion']
import { PanelSincronizacion } from '@/features/sincronizacion/components/panel-sincronizacion'
import { procesarAhoraEnFraccionamiento, reintentarTareaEnFraccionamiento } from '@/features/sincronizacion/actions'
import { estadoTareaParam } from '@/features/sincronizacion/filtros'
import { listTareasAbiertas, resumenSincronizacion } from '@/features/sincronizacion/queries'
import { listarInstalacionesDisponibles, listarSalidasDe } from '@/features/fraccionamientos/access-core'
import { guardarBotonesDeFraccionamiento } from '@/features/fraccionamientos/botones-actions'
import { BotonesFraccionamiento } from '@/features/fraccionamientos/components/botones-fraccionamiento'
import { MediosFraccionamiento } from '@/features/fraccionamientos/components/medios-fraccionamiento'
import { guardarMediosDeFraccionamiento } from '@/features/fraccionamientos/medios-actions'
import { FraccionamientoDialog } from '@/features/fraccionamientos/components/fraccionamiento-dialog'
import { FraccionamientoTabs } from '@/features/fraccionamientos/components/fraccionamiento-tabs'
import { LimitesDomicilioForm } from '@/features/fraccionamientos/components/limites-domicilio-form'
import { guardarLimitesDomicilio } from '@/features/fraccionamientos/limites-actions'
import { SalidasVigilanciaConfig, VigilanciaConfig } from '@/features/fraccionamientos/components/vigilancia-config'
import { getConfigVigilancia } from '@/features/fraccionamientos/vigilancia'
import {
  crearTitularVigilancia,
  guardarPerfilVigilancia,
  guardarSalidasVigilancia,
} from '@/features/fraccionamientos/vigilancia-actions'
import { listSalidasVigilancia } from '@/features/fraccionamientos/vigilancia-salidas'
import { getFraccionamiento, getLimitesDomicilio, listBotones, listMedios } from '@/features/fraccionamientos/queries'
import { TABS_FRACCIONAMIENTO } from '@/features/fraccionamientos/tabs'
import {
  crearCuentaServicioEnFraccionamiento,
  crearDomicilioEnFraccionamiento,
  eliminarDomicilioEnFraccionamiento,
  resumenEliminarDomicilioEnFraccionamiento,
} from '@/features/fraccionamientos/operacion-actions'
import {
  actualizarUsuarioEnFraccionamiento,
  cambiarEstadoUsuarioEnFraccionamiento,
  restablecerPasswordEnFraccionamiento,
  crearUsuarioEnFraccionamiento,
} from '@/features/fraccionamientos/usuarios-actions'
import { AddUserDialog } from '@/features/usuarios/components/add-user-dialog'
import { UsuariosView } from '@/features/usuarios/components/usuarios-view'
import { listUsuarios } from '@/features/usuarios/queries'
import { eliminarBoton, guardarBoton, reordenarBotones } from '@/features/app-botones/actions'
import { ConstructorBotones } from '@/features/app-botones/components/constructor-botones'
import { listarSalidasApp, listBotonesApp } from '@/features/app-botones/queries'
import { datosExportacion, ejecutarBloque, previsualizarCarga } from '@/features/carga-masiva/actions'
import { CargaMasivaTab } from '@/features/carga-masiva/components/carga-masiva-tab'
import { parseRouteId } from '@/lib/route-id'
import { requireSuperAdminPage } from '@/lib/auth/require-super-admin-page'
import { createClient } from '@/lib/supabase/server'
import { textoParam } from '@/lib/parametros-url'
import { numeroDePagina } from '@/lib/supabase/paginar'
import {
  actualizarEstadoStripe,
  conectarCuentaExistenteConsola,
  desconectarStripe,
  generarInvitacionStripe,
  generarEnlaceAltaStripe,
  guardarComisionConsola,
} from '@/features/pagos-en-linea/cuentas-actions'
import { estadoStripe, listPagosPorRevisar, obtenerCuentaStripe } from '@/features/pagos-en-linea/cuentas'
import { sincronizarCuentaStripe } from '@/features/pagos-en-linea/cuentas-stripe'
import { SUPER_ADMIN } from '@/lib/constants'
import { AvisoOAuth } from '@/features/pagos-en-linea/components/aviso-oauth'
import { avisoOAuth } from '@/features/pagos-en-linea/mensajes-oauth'
import { PagosEnLineaPanel } from '@/features/pagos-en-linea/components/pagos-en-linea-panel'
import { PagosPorRevisar } from '@/features/pagos-en-linea/components/pagos-por-revisar'

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)

export default async function FraccionamientoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const acceso = await requireSuperAdminPage()
  // Conectar, desconectar y la comisión son del super admin estricto; soporte solo ve el estado.
  const estricto = acceso?.rol === SUPER_ADMIN

  const id = parseRouteId((await params).id)
  if (id === null) notFound()

  const supabase = await createClient()
  const fraccionamiento = await getFraccionamiento(supabase, id)
  if (!fraccionamiento) notFound()

  const sp = await searchParams
  const t = first(sp.tab)
  const tab = TABS_FRACCIONAMIENTO.find((x) => x === t) ?? 'domicilios'

  const aviso = avisoOAuth(sp)
  let contenido: React.ReactNode
  let conceptos: Awaited<ReturnType<typeof listTiposCuotaConsola>> = []
  let perfilesServicio: Awaited<ReturnType<typeof listarPerfilesDe>> = null
  if (tab === 'domicilios') {
    const [domicilios, tiposCuota, perfiles] = await Promise.all([
      listDomiciliosConsola(supabase, id),
      listTiposCuotaConsola(supabase, id),
      fraccionamiento.instalacionId ? listarPerfilesDe(fraccionamiento.instalacionId) : Promise.resolve(null),
    ])
    conceptos = tiposCuota
    perfilesServicio = perfiles
    contenido = (
      <div className="space-y-4">
        {fraccionamiento.domicilios >= fraccionamiento.maxDomicilios && (
          <p className="text-sm text-muted-foreground">
            {msgTopeDomicilios(fraccionamiento.maxDomicilios)} Súbelo en Editar fraccionamiento para agregar más.
          </p>
        )}
        {conceptos.length === 0 && (
          <p className="text-sm text-muted-foreground">
            El administrador del fraccionamiento debe capturar los tipos de cuota primero.
          </p>
        )}
        <DomiciliosView
          rows={domicilios}
          mostrarEstatus={false}
          mostrarTipoCuota
          maxDomicilios={fraccionamiento.maxDomicilios}
          mostrarAcceso={Boolean(fraccionamiento.instalacionId)}
          emptyDescription="Aún no hay domicilios registrados en este fraccionamiento."
          hrefBase={`/admin/fraccionamientos/${id}/domicilios`}
          acciones={{
            eliminar: eliminarDomicilioEnFraccionamiento.bind(null, id),
            cargarResumen: resumenEliminarDomicilioEnFraccionamiento.bind(null, id),
          }}
        />
      </div>
    )
  } else if (tab === 'usuarios') {
    const estado = first(sp.estado) === 'inactivos' ? 'inactivos' : 'activos'
    const pagina = await listUsuarios(
      supabase,
      { activos: estado === 'activos', q: textoParam(sp.q), fraccionamientoId: id },
      numeroDePagina(sp.pagina),
    )
    contenido = (
      <UsuariosView
        pagina={pagina}
        // El super admin no es usuario de este fraccionamiento: no hay "usuario actual" en la tabla.
        currentUserId=""
        estado={estado}
        cambiarEstado={cambiarEstadoUsuarioEnFraccionamiento.bind(null, id)}
        actualizar={actualizarUsuarioEnFraccionamiento.bind(null, id)}
        restablecerPassword={restablecerPasswordEnFraccionamiento.bind(null, id)}
      />
    )
  } else if (tab === 'app') {
    const [botones, salidas] = await Promise.all([
      listBotonesApp(supabase, id),
      fraccionamiento.instalacionId ? listarSalidasApp(fraccionamiento.instalacionId) : Promise.resolve(null),
    ])
    contenido = (
      <SectionCard
        title="App de residentes"
        description="Botones que ven los residentes en la app para abrir accesos. Hasta 8, en una cuadrícula de dos columnas."
      >
        <ConstructorBotones
          botones={botones}
          salidas={salidas}
          tieneInstalacion={Boolean(fraccionamiento.instalacionId)}
          acciones={{
            guardar: guardarBoton.bind(null, id),
            eliminar: eliminarBoton.bind(null, id),
            reordenar: reordenarBotones.bind(null, id),
          }}
        />
      </SectionCard>
    )
  } else if (tab === 'cobro') {
    // Al volver del alta de Stripe se consulta la cuenta para reflejar `charges_enabled` sin esperar el webhook.
    if (first(sp.stripe) === 'retorno' || first(sp.stripe) === 'refrescar') {
      await sincronizarCuentaStripe(supabase, id).catch((e) => console.error('No se pudo consultar Stripe', e))
    }
    // Tipos de cuota (con perfiles de acceso) y reglas; la consola no muestra pagos ni morosidad.
    const [reglas, recargos, tiposCuota, mediosHabilitados, perfiles, cuentaStripe, porRevisar] = await Promise.all([
      obtenerReglasCobro(id),
      listConceptosRecargo(supabase, id),
      listTiposCuota(supabase, id),
      listMediosHabilitados(supabase, id),
      fraccionamiento.instalacionId ? listarPerfilesDe(fraccionamiento.instalacionId) : Promise.resolve(null),
      obtenerCuentaStripe(supabase, id),
      listPagosPorRevisar(supabase, id),
    ])
    contenido = (
      <div className="space-y-6">
      {aviso && <AvisoOAuth ok={aviso.ok} mensaje={aviso.mensaje} />}
      <PagosPorRevisar rows={porRevisar} />
      <TiposCuotaSection
        rows={tiposCuota}
        guardar={guardarTipoCuotaConsola.bind(null, id)}
        mediosHabilitados={mediosHabilitados}
        perfiles={perfiles}
        tieneInstalacion={Boolean(fraccionamiento.instalacionId)}
      />
      <CatalogoSection
        catalogo="recargos"
        rows={recargos.map((r) => ({ id: r.id, nombre: r.nombre, importe: Number(r.monto_recargo) }))}
        guardar={guardarRecargoConsola.bind(null, id)}
      />
      <SectionCard
        title="Reglas de cobro"
        description="Generación, vencimiento, gracia, recargo y umbral de morosidad de este fraccionamiento."
      >
        <ReglasCobroForm
          reglas={reglas}
          conceptos={recargos.map((r) => ({ id: r.id, nombre: r.nombre, monto: Number(r.monto_recargo) }))}
          guardar={guardarReglasCobroConsola.bind(null, id)}
        />
      </SectionCard>
      <SectionCard
        title="Pagos en línea"
        description="Cuenta de Stripe del fraccionamiento para que los residentes paguen con tarjeta desde la app."
      >
        <PagosEnLineaPanel
          estado={estadoStripe(cuentaStripe)}
          comisionACargo={cuentaStripe?.comisionACargo ?? null}
          guardarComision={estricto ? guardarComisionConsola.bind(null, id) : undefined}
          acciones={
            estricto
              ? {
                  conectarExistente: conectarCuentaExistenteConsola.bind(null, id),
                  generarInvitacion: generarInvitacionStripe.bind(null, id),
                  generarEnlace: generarEnlaceAltaStripe.bind(null, id),
                  actualizar: actualizarEstadoStripe.bind(null, id),
                  desconectar: desconectarStripe.bind(null, id),
                }
              : undefined
          }
          origen={cuentaStripe?.origen ?? null}
          soloLectura={!estricto}
        />
      </SectionCard>
      </div>
    )
  } else if (tab === 'carga') {
    contenido = (
      <CargaMasivaTab
        fraccionamiento={fraccionamiento.nombre}
        acciones={{
          previsualizar: previsualizarCarga.bind(null, id),
          ejecutar: ejecutarBloque.bind(null, id),
          exportar: datosExportacion.bind(null, id),
        }}
      />
    )
  } else if (vistaAccesos(sp.vista, VISTAS_CONSOLA) === 'registros') {
    contenido = (
      <AccesosVistas vista="registros" fijos={{ tab: 'accesos' }} vistas={VISTAS_CONSOLA}>
        {await RegistrosTab({
          fraccionamientoId: id,
          searchParams: sp,
          basePath: `/admin/fraccionamientos/${id}`,
          fijos: { tab: 'accesos', vista: 'registros' },
        })}
      </AccesosVistas>
    )
  } else if (vistaAccesos(sp.vista, VISTAS_CONSOLA) === 'configuracion') {
    // Configuración: lo que se ajusta al dar de alta el fraccionamiento (medios y botones de los controles).
    const [medios, botones, salidas, limites, vigilancia, perfilesVigilancia, salidasVigilancia] = await Promise.all([
      listMedios(supabase, id),
      listBotones(supabase, id),
      fraccionamiento.instalacionId ? listarSalidasDe(fraccionamiento.instalacionId) : Promise.resolve(null),
      getLimitesDomicilio(supabase, id),
      getConfigVigilancia(supabase, id),
      fraccionamiento.instalacionId ? listarPerfilesDe(fraccionamiento.instalacionId) : Promise.resolve(null),
      listSalidasVigilancia(supabase, id),
    ])
    contenido = (
      <AccesosVistas vista="configuracion" fijos={{ tab: 'accesos' }} vistas={VISTAS_CONSOLA}>
        <div className="space-y-6">
          <SectionCard
            title="Medios habilitados"
            description="Medios con los que los domicilios de este fraccionamiento pueden entrar."
          >
            <MediosFraccionamiento habilitados={medios} guardar={guardarMediosDeFraccionamiento.bind(null, id)} />
          </SectionCard>
          <SectionCard
            title="Límites por domicilio"
            description="Cuántos residentes, tarjetas y controles puede tener cada domicilio."
          >
            <LimitesDomicilioForm limites={limites} guardar={guardarLimitesDomicilio.bind(null, id)} />
          </SectionCard>
          <SectionCard
            title="Botones de los controles"
            description="Salida de la instalación que abre cada botón de los controles RF."
          >
            {fraccionamiento.instalacionId ? (
              <BotonesFraccionamiento
                salidas={salidas}
                botones={botones}
                guardar={guardarBotonesDeFraccionamiento.bind(null, id)}
              />
            ) : (
              <p className="text-sm text-secondary-foreground">
                Vincula una instalación de access-core para configurar los botones.
              </p>
            )}
          </SectionCard>
          <SectionCard
            title="Aperturas de vigilancia"
            description="Titular con el que vigilancia abre los accesos desde caseta, y el permiso que tiene."
          >
            {fraccionamiento.instalacionId ? (
              <VigilanciaConfig
                titularId={vigilancia.titularId}
                perfilId={vigilancia.perfilId}
                estado={vigilancia.estado}
                perfiles={perfilesVigilancia}
                crear={crearTitularVigilancia.bind(null, id)}
                guardar={guardarPerfilVigilancia.bind(null, id)}
              />
            ) : (
              <p className="text-sm text-secondary-foreground">
                Vincula una instalación de access-core para configurar las aperturas de vigilancia.
              </p>
            )}
          </SectionCard>
          <SectionCard
            title="Salidas de vigilancia"
            description="Salidas que vigilancia puede abrir desde caseta y el nombre con el que las ve. Son independientes de los botones de la app."
          >
            {fraccionamiento.instalacionId ? (
              <SalidasVigilanciaConfig
                salidas={salidas}
                habilitadas={salidasVigilancia}
                guardar={guardarSalidasVigilancia.bind(null, id)}
              />
            ) : (
              <p className="text-sm text-secondary-foreground">
                Vincula una instalación de access-core para configurar las aperturas de vigilancia.
              </p>
            )}
          </SectionCard>
        </div>
      </AccesosVistas>
    )
  } else {
    const [resumenSync, tareasSync] = await Promise.all([
      resumenSincronizacion(supabase, id),
      listTareasAbiertas(supabase, id, {
        consola: true,
        estado: estadoTareaParam(sp.estadoTarea),
        pagina: numeroDePagina(sp.pagina),
      }),
    ])
    contenido = (
      <AccesosVistas vista="sincronizacion" fijos={{ tab: 'accesos' }} vistas={VISTAS_CONSOLA}>
      <SectionCard title="Sincronización" description="Tareas pendientes o con error hacia access-core.">
            <PanelSincronizacion
              resumen={resumenSync}
              tareas={tareasSync.filas}
              paginacion={tareasSync}
              modo="consola"
              tieneInstalacion={Boolean(fraccionamiento.instalacionId)}
              mensajeSinInstalacion="Vincula una instalación de access-core para sincronizar."
              acciones={{
                procesar: procesarAhoraEnFraccionamiento.bind(null, id),
                reintentar: reintentarTareaEnFraccionamiento.bind(null, id),
              }}
            />
          </SectionCard>
      </AccesosVistas>
    )
  }

  const instalaciones = await listarInstalacionesDisponibles(supabase)

  return (
    <div className="space-y-6">
      <PageHeader
        title={fraccionamiento.nombre}
        breadcrumbs={[{ label: 'Fraccionamientos', href: '/admin/fraccionamientos' }, { label: fraccionamiento.nombre }]}
        homeHref="/admin"
        actions={
          <>
            <FraccionamientoDialog
              item={fraccionamiento}
              instalaciones={instalaciones}
              trigger={<Button variant="secondary">Editar fraccionamiento</Button>}
            />
            {tab === 'domicilios' && (
              <CrearCuentaServicioDialog
                perfiles={perfilesServicio}
                crear={crearCuentaServicioEnFraccionamiento.bind(null, id)}
              />
            )}
            {tab === 'domicilios' &&
              (fraccionamiento.domicilios >= fraccionamiento.maxDomicilios ? (
                <Button disabled title={msgTopeDomicilios(fraccionamiento.maxDomicilios)}>
                  <Plus /> Nuevo domicilio
                </Button>
              ) : conceptos.length === 0 ? (
                <Button disabled>
                  <Plus /> Nuevo domicilio
                </Button>
              ) : (
                <AddDomicilioDialog
                  conceptos={conceptos}
                  mostrarImporte={false}
                  crear={crearDomicilioEnFraccionamiento.bind(null, id)}
                />
              ))}
            {tab === 'usuarios' && <AddUserDialog crear={crearUsuarioEnFraccionamiento.bind(null, id)} />}
          </>
        }
      />
      <FraccionamientoTabs id={id} tab={tab}>
        <TabsContent value={tab}>{contenido}</TabsContent>
      </FraccionamientoTabs>
    </div>
  )
}
