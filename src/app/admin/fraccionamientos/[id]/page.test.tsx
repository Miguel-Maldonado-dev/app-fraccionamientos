import { render, screen } from '@testing-library/react'
import type { FraccionamientoResumen } from '@/features/fraccionamientos/queries'

const requireSuperAdminPage = vi.fn()
const getFraccionamiento = vi.fn()
const listUsuarios = vi.fn()
const listDomiciliosConsola = vi.fn()
const listTiposCuotaConsola = vi.fn()
const listarInstalacionesDisponibles = vi.fn()
const listarSalidasDe = vi.fn()
const listMedios = vi.fn()
const listBotones = vi.fn()
const listBotonesApp = vi.fn()
const listarSalidasApp = vi.fn()
const notFound = vi.fn(() => {
  throw new Error('NEXT_NOT_FOUND')
})
vi.mock('@/lib/auth/require-super-admin-page', () => ({ requireSuperAdminPage: () => requireSuperAdminPage() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }))
vi.mock('@/features/fraccionamientos/queries', () => ({
  getFraccionamiento: (...a: unknown[]) => getFraccionamiento(...a),
  listMedios: (...a: unknown[]) => listMedios(...a),
  listBotones: (...a: unknown[]) => listBotones(...a),
  getLimitesDomicilio: vi.fn().mockResolvedValue({ maxResidentes: 6, maxTarjetas: 4, maxControles: 2 }),
}))
vi.mock('@/features/fraccionamientos/limites-actions', () => ({ guardarLimitesDomicilio: vi.fn() }))
const getConfigVigilancia = vi.fn()
vi.mock('@/features/fraccionamientos/vigilancia', () => ({ getConfigVigilancia: (...a: unknown[]) => getConfigVigilancia(...a) }))
vi.mock('@/features/fraccionamientos/vigilancia-actions', () => ({
  crearTitularVigilancia: vi.fn(),
  guardarPerfilVigilancia: vi.fn(),
  guardarSalidasVigilancia: vi.fn(),
}))
const listSalidasVigilancia = vi.fn()
vi.mock('@/features/fraccionamientos/vigilancia-salidas', async (orig) => ({
  ...(await orig<typeof import('@/features/fraccionamientos/vigilancia-salidas')>()),
  listSalidasVigilancia: (...a: unknown[]) => listSalidasVigilancia(...a),
}))
vi.mock('@/features/fraccionamientos/access-core', () => ({
  listarInstalacionesDisponibles: (...a: unknown[]) => listarInstalacionesDisponibles(...a),
  listarSalidasDe: (...a: unknown[]) => listarSalidasDe(...a),
}))
const listTareasAbiertas = vi.fn()
vi.mock('@/features/sincronizacion/queries', () => ({
  listTareasAbiertas: (...a: unknown[]) => listTareasAbiertas(...a),
  resumenSincronizacion: vi.fn().mockResolvedValue({ pendientes: 0, errores: 0, ultimaOk: null }),
}))
vi.mock('@/features/sincronizacion/actions', () => ({
  procesarAhoraEnFraccionamiento: vi.fn(),
  reintentarTareaEnFraccionamiento: vi.fn(),
}))
vi.mock('@/features/app-botones/queries', () => ({
  listBotonesApp: (...a: unknown[]) => listBotonesApp(...a),
  listarSalidasApp: (...a: unknown[]) => listarSalidasApp(...a),
}))
vi.mock('@/features/app-botones/actions', () => ({ guardarBoton: vi.fn(), eliminarBoton: vi.fn(), reordenarBotones: vi.fn() }))
vi.mock('@/features/fraccionamientos/medios-actions', () => ({ guardarMediosDeFraccionamiento: vi.fn() }))
vi.mock('@/features/fraccionamientos/botones-actions', () => ({ guardarBotonesDeFraccionamiento: vi.fn() }))
vi.mock('@/features/domicilios/queries', () => ({
  listDomiciliosConsola: (...a: unknown[]) => listDomiciliosConsola(...a),
  listTiposCuotaConsola: (...a: unknown[]) => listTiposCuotaConsola(...a),
}))
vi.mock('@/features/fraccionamientos/operacion-actions', () => ({
  crearDomicilioEnFraccionamiento: vi.fn(),
  crearCuentaServicioEnFraccionamiento: vi.fn(),
  eliminarDomicilioEnFraccionamiento: vi.fn(),
  resumenEliminarDomicilioEnFraccionamiento: vi.fn(),
}))
vi.mock('@/features/domicilios/actions', () => ({
  crearDomicilio: vi.fn(),
  actualizarDomicilio: vi.fn(),
  eliminarDomicilio: vi.fn(),
  resumenEliminarDomicilio: vi.fn(),
}))
vi.mock('@/features/usuarios/queries', () => ({ listUsuarios: (...a: unknown[]) => listUsuarios(...a) }))
vi.mock('@/features/fraccionamientos/actions', () => ({ crearFraccionamiento: vi.fn(), actualizarFraccionamiento: vi.fn() }))
vi.mock('@/features/fraccionamientos/usuarios-actions', () => ({
  crearUsuarioEnFraccionamiento: vi.fn(),
  cambiarEstadoUsuarioEnFraccionamiento: vi.fn(),
  actualizarUsuarioEnFraccionamiento: vi.fn(),
  restablecerPasswordEnFraccionamiento: vi.fn(),
}))
vi.mock('@/features/usuarios/actions', () => ({ crearUsuario: vi.fn(), cambiarEstadoUsuario: vi.fn(), actualizarUsuario: vi.fn(), restablecerPasswordUsuario: vi.fn() }))
vi.mock('next/navigation', () => ({
  notFound: () => notFound(),
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/admin/fraccionamientos/5',
  useSearchParams: () => new URLSearchParams(),
}))

const obtenerReglasCobro = vi.fn()
const listConceptosRecargo = vi.fn()
vi.mock('@/features/reglas-cobro/queries', () => ({ obtenerReglasCobro: (...a: unknown[]) => obtenerReglasCobro(...a) }))
vi.mock('@/features/carga-masiva/actions', () => ({
  previsualizarCarga: vi.fn(),
  ejecutarBloque: vi.fn(),
  datosExportacion: vi.fn(),
}))
vi.mock('@/features/reglas-cobro/actions', () => ({ guardarReglasCobroConsola: vi.fn() }))
const obtenerCuentaStripe = vi.fn()
const listPagosPorRevisar = vi.fn()
const sincronizarCuentaStripe = vi.fn()
vi.mock('@/features/pagos-en-linea/cuentas', async (orig) => ({
  ...(await orig<typeof import('@/features/pagos-en-linea/cuentas')>()),
  obtenerCuentaStripe: (...a: unknown[]) => obtenerCuentaStripe(...a),
  listPagosPorRevisar: (...a: unknown[]) => listPagosPorRevisar(...a),
}))
vi.mock('@/features/pagos-en-linea/cuentas-stripe', () => ({
  sincronizarCuentaStripe: (...a: unknown[]) => sincronizarCuentaStripe(...a),
}))
vi.mock('@/features/pagos-en-linea/cuentas-actions', () => ({
  generarEnlaceAltaStripe: vi.fn(),
  conectarCuentaExistenteConsola: vi.fn(),
  generarInvitacionStripe: vi.fn(),
  actualizarEstadoStripe: vi.fn(),
  desconectarStripe: vi.fn(),
  guardarComisionConsola: vi.fn(),
}))
const { listTiposCuota, listMediosHabilitados, listarPerfilesDe } = vi.hoisted(() => ({
  listTiposCuota: vi.fn().mockResolvedValue([]),
  listMediosHabilitados: vi.fn().mockResolvedValue([]),
  listarPerfilesDe: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/features/catalogos/queries', () => ({
  listTiposCuota: (...a: unknown[]) => listTiposCuota(...a),
  listMediosHabilitados: (...a: unknown[]) => listMediosHabilitados(...a),
}))
vi.mock('@/features/catalogos/access-core', () => ({ listarPerfilesDe: (...a: unknown[]) => listarPerfilesDe(...a) }))
vi.mock('@/features/catalogos/actions', () => ({ guardarTipoCuotaConsola: vi.fn(), guardarRecargoConsola: vi.fn() }))
vi.mock('@/features/cuotas/queries', () => ({ listConceptosRecargo: (...a: unknown[]) => listConceptosRecargo(...a) }))

const consultarRegistros = vi.fn()
const opcionesRegistros = vi.fn()
vi.mock('@/features/registros-acceso/actions', () => ({
  consultarRegistros: (...a: unknown[]) => consultarRegistros(...a),
  opcionesRegistros: (...a: unknown[]) => opcionesRegistros(...a),
}))

import FraccionamientoPage from './page'

const fracc: FraccionamientoResumen = {
  id: 5,
  nombre: 'Los Pinos',
  slug: 'los-pinos',
  activo: true,
  instalacionId: null,
  instalacionNombre: null,
  usuarios: 1,
  domicilios: 0,
  maxDomicilios: 150,
}
const usuario = { id: 'u1', user_name: 'Ana Pérez', email: 'ana@x.com', rol: 'administrador', is_active: true }

const domicilio = {
  id: 8,
  direccion: 'LAGO UNO 12',
  fecha_alta: '2026-01-05',
  observaciones: null,
  residente_principal: 'Ana',
  id_concepto: null,
  tipo_cuota: null,
  medios: null,
  estatus: null,
}
const concepto = { id: 3, nombre: 'Completa' }

const props = (id: string, sp: Record<string, string> = {}) => ({
  params: Promise.resolve({ id }),
  searchParams: Promise.resolve(sp),
})

describe('detalle de fraccionamiento', () => {
  beforeEach(() => {
    getConfigVigilancia.mockResolvedValue({ titularId: null, perfilId: null, estado: 'sin-configurar' })
    requireSuperAdminPage.mockReset().mockResolvedValue({ id: 'u1', rol: 'super_admin' })
    getFraccionamiento.mockReset().mockResolvedValue(fracc)
    obtenerCuentaStripe.mockReset().mockResolvedValue(null)
    listPagosPorRevisar.mockReset().mockResolvedValue([])
    sincronizarCuentaStripe.mockReset().mockResolvedValue(true)
    listUsuarios.mockReset().mockResolvedValue({ filas: [usuario], total: 1, pagina: 1, paginas: 1 })
    listDomiciliosConsola.mockReset().mockResolvedValue([domicilio])
    listTiposCuotaConsola.mockReset().mockResolvedValue([concepto])
    listarInstalacionesDisponibles.mockReset().mockResolvedValue([])
    listarSalidasDe.mockReset().mockResolvedValue([])
    listSalidasVigilancia.mockReset().mockResolvedValue([])
    listMedios.mockReset().mockResolvedValue(['tarjeta'])
    listTareasAbiertas.mockReset().mockResolvedValue({ filas: [], total: 0, pagina: 1, paginas: 1 })
    listBotones.mockReset().mockResolvedValue([])
    listBotonesApp.mockReset().mockResolvedValue([])
    listarSalidasApp.mockReset().mockResolvedValue([])
    notFound.mockClear()
  })

  it('exige super admin antes de leer', async () => {
    requireSuperAdminPage.mockRejectedValue(new Error('NEXT_NOT_FOUND'))
    await expect(FraccionamientoPage(props('5'))).rejects.toThrow('NEXT_NOT_FOUND')
    expect(getFraccionamiento).not.toHaveBeenCalled()
  })

  it.each(['abc', '5abc', '0', '-1', '1.5'])('id %s no válido → notFound()', async (id) => {
    await expect(FraccionamientoPage(props(id))).rejects.toThrow('NEXT_NOT_FOUND')
    expect(notFound).toHaveBeenCalled()
    expect(getFraccionamiento).not.toHaveBeenCalled()
  })

  it('fraccionamiento inexistente → notFound()', async () => {
    getFraccionamiento.mockResolvedValue(null)
    await expect(FraccionamientoPage(props('99'))).rejects.toThrow('NEXT_NOT_FOUND')
    expect(getFraccionamiento).toHaveBeenCalledWith({}, 99)
    expect(notFound).toHaveBeenCalled()
  })

  it('pestaña Usuarios: encabezado, acciones y usuarios del fraccionamiento', async () => {
    render(await FraccionamientoPage(props('5', { tab: 'usuarios' })))
    expect(screen.getByRole('heading', { name: 'Los Pinos' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Fraccionamientos' })).toHaveAttribute('href', '/admin/fraccionamientos')
    expect(screen.getByRole('button', { name: 'Editar fraccionamiento' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Nuevo usuario/i })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Usuarios' })).toHaveAttribute('aria-selected', 'true')
    expect(listUsuarios).toHaveBeenCalledWith({}, { activos: true, q: '', fraccionamientoId: 5 }, 1)
    expect(screen.getByText('Ana Pérez')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Editar usuario' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Restablecer contraseña de/ })).toBeInTheDocument()
  })

  it('estado=inactivos lee los inactivos', async () => {
    render(await FraccionamientoPage(props('5', { tab: 'usuarios', estado: 'inactivos' })))
    expect(listUsuarios).toHaveBeenCalledWith({}, { activos: false, q: '', fraccionamientoId: 5 }, 1)
  })

  it('por defecto abre Domicilios del fraccionamiento, sin estatus y con enlaces de consola', async () => {
    render(await FraccionamientoPage(props('5')))
    expect(screen.getByRole('tab', { name: 'Domicilios' })).toHaveAttribute('aria-selected', 'true')
    expect(listDomiciliosConsola).toHaveBeenCalledWith({}, 5)
    expect(listTiposCuotaConsola).toHaveBeenCalledWith({}, 5)
    expect(screen.queryByRole('columnheader', { name: 'Estatus' })).not.toBeInTheDocument()
    expect(screen.queryByText('Al corriente')).not.toBeInTheDocument()
    expect(screen.queryByText('Moroso')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAGO UNO 12' })).toHaveAttribute(
      'href',
      '/admin/fraccionamientos/5/domicilios/8',
    )
    expect(screen.getByRole('button', { name: /Nuevo domicilio/i })).toBeEnabled()
    expect(screen.queryByRole('button', { name: /Nuevo usuario/i })).not.toBeInTheDocument()
    expect(listUsuarios).not.toHaveBeenCalled()
  })

  it('no pasa funciones a DomiciliosView (frontera Server → Client)', async () => {
    const tree = (await FraccionamientoPage(props('5'))) as React.ReactElement
    const encontrados: Record<string, unknown>[] = []
    const visitar = (n: unknown) => {
      if (!n || typeof n !== 'object') return
      if (Array.isArray(n)) return n.forEach(visitar)
      const el = n as React.ReactElement<Record<string, unknown>>
      if ((el.type as { name?: string })?.name === 'DomiciliosView') encontrados.push(el.props)
      const hijos = el.props?.children
      if (hijos) visitar(hijos)
      for (const v of Object.values(el.props ?? {})) if (v && typeof v === 'object' && v !== hijos) visitar(v)
    }
    visitar(tree)
    expect(encontrados).toHaveLength(1)
    expect(Object.values(encontrados[0]).filter((v) => typeof v === 'function')).toEqual([])
    expect(encontrados[0].hrefBase).toBe('/admin/fraccionamientos/5/domicilios')
  })

  it('Crear cuenta de servicio: sin panel queda deshabilitado con el motivo; con perfiles se habilita', async () => {
    render(await FraccionamientoPage(props('5')))
    expect(screen.getByRole('button', { name: /Crear cuenta de servicio/ })).toBeDisabled()
    expect(screen.getByText('Configura el panel de acceso para crear cuentas de servicio')).toBeInTheDocument()
  })

  it('Crear cuenta de servicio con instalación y perfiles: habilitado', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    listarPerfilesDe.mockResolvedValue([{ id: 'p1', nombre: 'Servicios' }])
    render(await FraccionamientoPage(props('5')))
    expect(listarPerfilesDe).toHaveBeenCalledWith('i-1')
    expect(screen.getByRole('button', { name: /Crear cuenta de servicio/ })).toBeEnabled()
  })

  it('sin tipos de cuota: botón deshabilitado y aviso', async () => {
    listTiposCuotaConsola.mockResolvedValue([])
    render(await FraccionamientoPage(props('5')))
    expect(screen.getByRole('button', { name: /Nuevo domicilio/i })).toBeDisabled()
    expect(
      screen.getByText('El administrador del fraccionamiento debe capturar los tipos de cuota primero.'),
    ).toBeInTheDocument()
  })

  it('pestaña Cobro: sección Pagos en línea, aviso de revisar y consulta a Stripe al volver', async () => {
    obtenerReglasCobro.mockResolvedValue({ diaGeneracion: null, diaVencimiento: 31, diasGracia: 5, cuotasParaMoroso: 1, conceptoRecargoId: null })
    listConceptosRecargo.mockResolvedValue([])
    obtenerCuentaStripe.mockResolvedValue({ cuentaId: 'acct_1', cobrosHabilitados: false, comisionACargo: 'residente' })
    listPagosPorRevisar.mockResolvedValue([
      { id: 1, createdAt: '2026-11-20T10:00:00Z', total: 520, detalle: 'Cuota 4: ya pagada', paymentIntentId: 'pi_123' },
    ])
    render(await FraccionamientoPage(props('5', { tab: 'cobro', stripe: 'retorno' })))
    expect(sincronizarCuentaStripe).toHaveBeenCalledWith({}, 5)
    expect(listPagosPorRevisar).toHaveBeenCalledWith({}, 5)
    expect(screen.getByRole('heading', { name: 'Pagos en línea' })).toBeInTheDocument()
    expect(screen.getByTestId('estado-stripe')).toHaveTextContent('Pendiente de completar')
    expect(screen.getByRole('button', { name: 'Generar enlace de alta' })).toBeInTheDocument()
    expect(screen.getByText('Pagos en línea por revisar')).toBeInTheDocument()
    expect(screen.getByText('pi_123')).toBeInTheDocument()
  })

  it('pestaña Cobro: soporte ve Stripe en solo lectura', async () => {
    requireSuperAdminPage.mockResolvedValue({ id: 'u9', rol: 'soporte' })
    obtenerReglasCobro.mockResolvedValue({ diaGeneracion: null, diaVencimiento: 31, diasGracia: 5, cuotasParaMoroso: 1, conceptoRecargoId: null })
    listConceptosRecargo.mockResolvedValue([])
    obtenerCuentaStripe.mockResolvedValue({ cuentaId: 'acct_1', cobrosHabilitados: true, comisionACargo: 'residente' })
    listPagosPorRevisar.mockResolvedValue([])
    render(await FraccionamientoPage(props('5', { tab: 'cobro' })))
    expect(screen.getByTestId('estado-stripe')).toHaveTextContent('Activa')
    expect(screen.getByTestId('stripe-solo-lectura')).toBeInTheDocument()
    expect(screen.getByTestId('comision-texto')).toHaveTextContent('El residente')
    expect(screen.queryByRole('button', { name: /Conectar|enlace|Desconectar|Actualizar/ })).not.toBeInTheDocument()
  })

  it('pestaña Cobro: tipos de cuota del fraccionamiento y reglas, sin datos de pagos', async () => {
    obtenerReglasCobro.mockResolvedValue({
      diaGeneracion: null,
      diaVencimiento: 31,
      diasGracia: 5,
      cuotasParaMoroso: 1,
      conceptoRecargoId: null,
    })
    listConceptosRecargo.mockResolvedValue([{ id: 3, nombre: 'Recargo', monto_recargo: 100 }])
    render(await FraccionamientoPage(props('5', { tab: 'cobro' })))
    expect(screen.getByRole('tab', { name: 'Cobro' })).toHaveAttribute('aria-selected', 'true')
    expect(listTiposCuota).toHaveBeenCalledWith({}, 5)
    expect(listMediosHabilitados).toHaveBeenCalledWith({}, 5)
    expect(screen.getByText('Tipos de cuota mensual')).toBeInTheDocument()
    expect(obtenerReglasCobro).toHaveBeenCalledWith(5)
    expect(listConceptosRecargo).toHaveBeenCalledWith({}, 5)
    expect(screen.getByRole('heading', { name: 'Recargos' })).toBeInTheDocument()
    expect(screen.getByLabelText('Día de vencimiento')).toHaveValue(31)
    expect(screen.getByRole('button', { name: 'Guardar reglas' })).toBeInTheDocument()
    expect(listDomiciliosConsola).not.toHaveBeenCalled()
    expect(screen.queryByText(/moroso(s)?$/i, { selector: 'th,td' })).not.toBeInTheDocument()
  })

  it('pestaña Carga masiva: aviso de orden y un bloque por tipo', async () => {
    render(await FraccionamientoPage(props('5', { tab: 'carga' })))
    expect(screen.getByRole('tab', { name: 'Carga masiva' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/Orden sugerido/)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Descargar plantilla' })).toHaveLength(3)
    expect(listDomiciliosConsola).not.toHaveBeenCalled()
  })

  it('pestaña App de residentes: constructor con vista previa, sin consultar salidas sin instalación', async () => {
    listBotonesApp.mockResolvedValue([
      { id: 1, orden: 1, nombre: 'Pluma', icono: 'pluma', ancho_completo: false, salida_id: null, salida_nombre: null },
    ])
    render(await FraccionamientoPage(props('5', { tab: 'app' })))
    expect(screen.getByRole('tab', { name: 'App de residentes' })).toHaveAttribute('aria-selected', 'true')
    expect(listBotonesApp).toHaveBeenCalledWith({}, 5)
    expect(listarSalidasApp).not.toHaveBeenCalled()
    expect(screen.getByText('1 de 8')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Vista previa de la app' })).toBeInTheDocument()
  })

  it('pestaña App de residentes con instalación consulta salidas', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    render(await FraccionamientoPage(props('5', { tab: 'app' })))
    expect(listarSalidasApp).toHaveBeenCalledWith('i-1')
  })

  it('accesos · Configuración sin instalación: medios y aviso para vincular, sin consultar salidas ni sincronización', async () => {
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'configuracion' })))
    expect(screen.getByRole('tab', { name: 'Accesos' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Configuración' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Medios habilitados')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Tarjeta' })).toBeChecked()
    expect(screen.getByText('Límites por domicilio')).toBeInTheDocument()
    expect(screen.getByLabelText('Residentes por domicilio')).toHaveValue(6)
    expect(screen.getByLabelText('Tarjetas por domicilio')).toHaveValue(4)
    expect(screen.getByText('Botones de los controles')).toBeInTheDocument()
    expect(screen.getByText('Vincula una instalación de access-core para configurar los botones.')).toBeInTheDocument()
    expect(screen.getByText('Aperturas de vigilancia')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Crear titular de vigilancia' })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Botón 1' })).not.toBeInTheDocument()
    expect(listarSalidasDe).not.toHaveBeenCalled()
    expect(listTareasAbiertas).not.toHaveBeenCalled()
    expect(screen.queryByText('Acceso vehicular')).not.toBeInTheDocument()
    expect(screen.queryByText('Tarjetas de acceso')).not.toBeInTheDocument()
  })

  it('accesos · Configuración: salidas de vigilancia con casilla y nombre', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    listarSalidasDe.mockResolvedValue([
      { id: 's-1', panelId: 'p', panelCodigo: 'P1', salida: 0, alias: 'Pluma' },
      { id: 's-2', panelId: 'p', panelCodigo: 'P1', salida: 1, alias: '' },
    ])
    listSalidasVigilancia.mockResolvedValue([{ salidaId: 's-2', nombre: 'Peatonal' }])
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'configuracion' })))
    expect(listSalidasVigilancia).toHaveBeenCalledWith({}, 5)
    expect(screen.getByRole('checkbox', { name: 'Habilitar P1 · Salida 2' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Habilitar P1 · Pluma' })).not.toBeChecked()
    expect(screen.getByLabelText('Nombre de P1 · Salida 2')).toHaveValue('Peatonal')
    expect(screen.getByLabelText('Nombre de P1 · Pluma')).toHaveValue('Pluma')
    expect(screen.getByRole('button', { name: 'Seleccionar todas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar salidas' })).toBeInTheDocument()
  })

  it('accesos · Configuración con instalación: consulta salidas y muestra los botones', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'configuracion' })))
    expect(listarSalidasDe).toHaveBeenCalledWith('i-1')
    expect(screen.getByRole('combobox', { name: 'Botón 1' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Crear titular de vigilancia' })).toBeInTheDocument()
    expect(screen.getByText('Sin configurar')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Procesar ahora' })).not.toBeInTheDocument()
  })

  it('accesos · Sincronización: solo el estado con access-core, sin medios ni botones', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'sincronizacion' })))
    expect(screen.getByRole('button', { name: 'Procesar ahora' })).toBeInTheDocument()
    expect(listTareasAbiertas).toHaveBeenCalledWith(expect.anything(), 5, { consola: true, estado: null, pagina: 1 })
    expect(screen.queryByText('Medios habilitados')).not.toBeInTheDocument()
    expect(listarSalidasDe).not.toHaveBeenCalled()
  })

  it('accesos · Sincronización sin instalación: aviso para vincular', async () => {
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'sincronizacion' })))
    expect(screen.getByText('Vincula una instalación de access-core para sincronizar.')).toBeInTheDocument()
  })

  it('pestaña accesos no revela el pago: asignar se muestra genérico', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    listTareasAbiertas.mockResolvedValue({
      filas: [
        { id: 't', domicilio_id: 1, entidad: 'domicilio', operacion: 'asignar', estado: 'pendiente', intentos: 0, ultimo_error: null, direccion: 'Calle 1' },
      ],
      total: 1,
      pagina: 1,
      paginas: 1,
    })
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'sincronizacion' })))
    expect(screen.getByText('Actualizar acceso')).toBeInTheDocument()
    expect(screen.queryByText('Asignar permiso')).not.toBeInTheDocument()
  })

  it('pestaña accesos con la API caída: botones deshabilitados con aviso', async () => {
    getFraccionamiento.mockResolvedValue({ ...fracc, instalacionId: 'i-1', instalacionNombre: 'Norte' })
    listarSalidasDe.mockResolvedValue(null)
    render(await FraccionamientoPage(props('5', { tab: 'accesos', vista: 'configuracion' })))
    expect(screen.getByText('No se pudo consultar access-core')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Botón 1' })).toBeDisabled()
  })

  it('no hay pestañas de catálogos y ?tab=cuotas cae en domicilios', async () => {
    render(await FraccionamientoPage(props('5', { tab: 'cuotas' })))
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Domicilios', 'Usuarios', 'Accesos', 'App de residentes', 'Cobro', 'Carga masiva'])
    expect(screen.getByRole('tab', { name: 'Domicilios' })).toHaveAttribute('aria-selected', 'true')
  })

  it('pestaña accesos por omisión muestra Registros con el id del fraccionamiento', async () => {
    consultarRegistros.mockResolvedValue({ ok: true, filas: [], total: 0, pagina: 1, paginas: 0 })
    opcionesRegistros.mockResolvedValue({ domicilios: [], paneles: [] })
    render(await FraccionamientoPage(props('5', { tab: 'accesos' })))
    expect(screen.getByRole('tab', { name: 'Registros' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('tab').slice(-3).map((t) => t.textContent)).toEqual(['Registros', 'Configuración', 'Sincronización'])
    // Sin aplicar filtros no se consulta; las opciones de los filtros sí se cargan.
    expect(consultarRegistros).not.toHaveBeenCalled()
    expect(opcionesRegistros).toHaveBeenCalledWith(5)
    expect(screen.getByText(/Configura los filtros y presiona/)).toBeInTheDocument()
    expect(screen.queryByText('Medios habilitados')).not.toBeInTheDocument()
  })
})
