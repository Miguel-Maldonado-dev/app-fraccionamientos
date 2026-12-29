import { render, screen } from '@testing-library/react'

const getCurrentUser = vi.fn()
const getPinDomicilio = vi.fn()
const domicilioSincronizado = vi.fn()
const listControles = vi.fn()
const listBotonesConfigurados = vi.fn()
const estadoDeEntidades = vi.fn()
const getDomicilioInfo = vi.fn()
const getEstadoAccesoDomicilio = vi.fn()
const AccesoForzado = vi.fn<(props: Record<string, unknown>) => null>(() => null)
const AccesosSection = vi.fn<(props: Record<string, unknown>) => null>(() => null)
const CuotasSection = vi.fn<(props: Record<string, unknown>) => null>(() => null)
const PagosExtraSection = vi.fn<(props: Record<string, unknown>) => null>(() => null)
const ResidentesSection = vi.fn<(props: Record<string, unknown>) => null>(() => null)
const listarPerfilesDe = vi.fn()
const getInstalacionDomicilio = vi.fn()
const { vacio, nada } = vi.hoisted(() => ({
  vacio: () => vi.fn().mockResolvedValue([]),
  nada: () => null,
}))

vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NOT_FOUND')
  }),
  useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }))
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: () => getCurrentUser() }))
vi.mock('@/features/accesos/components/accesos-section', () => ({
  AccesosSection: (p: Record<string, unknown>) => AccesosSection(p),
}))
vi.mock('@/features/accesos/components/sync-estado', () => ({ SyncEstado: nada }))
vi.mock('@/features/accesos/queries', () => ({ listTelefonos: vacio(), listTarjetas: vacio() }))
vi.mock('@/features/controles/queries', () => ({
  listControles: (...a: unknown[]) => listControles(...a),
  listBotonesConfigurados: (...a: unknown[]) => listBotonesConfigurados(...a),
}))
vi.mock('@/features/pin/queries', () => ({
  getPinDomicilio: (...a: unknown[]) => getPinDomicilio(...a),
  domicilioSincronizado: (...a: unknown[]) => domicilioSincronizado(...a),
}))
vi.mock('@/features/catalogos/queries', () => ({ listTiposCuota: vacio() }))
vi.mock('@/features/cuotas/components/cuotas-section', () => ({ CuotasSection: (p: Record<string, unknown>) => CuotasSection(p) }))
vi.mock('@/features/cuotas/queries', () => ({
  listAnios: vacio(),
  listConceptosDescuento: vacio(),
  listConceptosRecargo: vacio(),
  listCuotasDomicilio: vacio(),
  listMeses: vacio(),
}))
vi.mock('@/features/domicilios/components/acceso-forzado', () => ({ AccesoForzado: (p: Record<string, unknown>) => AccesoForzado(p) }))
const infoCard = vi.fn()
vi.mock('@/features/domicilios/components/domicilio-info-card', () => ({
  DomicilioInfoCard: (p: Record<string, unknown>) => {
    infoCard(p)
    return null
  },
}))
vi.mock('@/features/domicilios/components/edit-domicilio-dialog', () => ({ EditDomicilioDialog: nada }))
vi.mock('@/features/domicilios/queries', () => ({
  getDomicilioConcepto: vi.fn().mockResolvedValue(null),
  getDomicilioInfo: (...a: unknown[]) => getDomicilioInfo(...a),
  getEstadoAccesoDomicilio: (...a: unknown[]) => getEstadoAccesoDomicilio(...a),
  getPermisoDomicilio: vi.fn().mockResolvedValue(null),
  getInstalacionDomicilio: (...a: unknown[]) => getInstalacionDomicilio(...a),
  listConceptosRecurrentes: vacio(),
  listDomiciliosOptions: vacio(),
}))
vi.mock('@/features/pagos/components/pagos-extra-section', () => ({ PagosExtraSection: (p: Record<string, unknown>) => PagosExtraSection(p) }))
vi.mock('@/features/pagos/components/recibo-por-cuota', () => ({ ReciboPorCuota: nada }))
vi.mock('@/features/pagos/components/registrar-pago-cuota-dialog', () => ({ RegistrarPagoCuotaDialog: nada }))
vi.mock('@/features/pagos/queries', () => ({
  listConceptosExtra: vacio(),
  listMetodosPago: vacio(),
  listPagosExtraDomicilio: vacio(),
}))
vi.mock('@/features/residentes/components/residentes-section', () => ({ ResidentesSection: (p: Record<string, unknown>) => ResidentesSection(p) }))
vi.mock('@/features/catalogos/access-core', () => ({ listarPerfilesDe: (...a: unknown[]) => listarPerfilesDe(...a) }))
vi.mock('@/features/domicilios/components/cambiar-perfil-servicio-dialog', () => ({ CambiarPerfilServicioDialog: () => 'CAMBIAR_PERFIL' }))
vi.mock('@/features/fraccionamientos/queries', () => ({
  getLimitesDeDomicilio: vi.fn().mockResolvedValue({ maxResidentes: 5, maxTarjetas: 5, maxControles: 2 }),
}))
vi.mock('@/features/residentes/queries', () => ({
  listResidentesDomicilio: vacio(),
  getMaxResidentesApp: vi.fn().mockResolvedValue(5),
  listDispositivos: vacio(),
}))
vi.mock('@/features/sincronizacion/queries', () => ({
  estadoDeEntidades: (...a: unknown[]) => estadoDeEntidades(...a),
  estadoDomicilio: vi.fn().mockResolvedValue(null),
}))

import DomicilioDetallePage from './page'
import { getPermisoDomicilio } from '@/features/domicilios/queries'
import { estadoDomicilio } from '@/features/sincronizacion/queries'

const usuario = (roleName: string) => ({ id: 'u1', email: 'a@b.c', userName: 'Ana', roleName, isActive: true })
const props = { params: Promise.resolve({ id: '8' }) }
const ultimasProps = () => AccesosSection.mock.calls.at(-1)![0]

describe('detalle de domicilio · controles y PIN', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getDomicilioInfo.mockResolvedValue({ id: 8, direccion: 'LAGO 1', medios: ['control', 'pin'], id_concepto: 1 })
    listControles.mockResolvedValue([{ id: 41, botones: [] }])
    listBotonesConfigurados.mockResolvedValue([0, 2])
    domicilioSincronizado.mockResolvedValue(true)
    getPinDomicilio.mockResolvedValue('1234')
    estadoDeEntidades.mockResolvedValue(new Map())
    getEstadoAccesoDomicilio.mockResolvedValue({ es_moroso: true, acceso_forzado: null, forzado_por_nombre: null, forzado_en: null })
  })

  it.each(['administrador', 'tesorero'])('%s ve el PIN guardado', async (rol) => {
    getCurrentUser.mockResolvedValue(usuario(rol))
    render(await DomicilioDetallePage(props))
    expect(getPinDomicilio).toHaveBeenCalledWith(expect.anything(), 8)
    expect(ultimasProps()).toMatchObject({ pin: { valor: '1234', sincronizado: true } })
  })

  it.each(['comite'])('%s no lee pines_acceso: recibe pin undefined', async (rol) => {
    getCurrentUser.mockResolvedValue(usuario(rol))
    render(await DomicilioDetallePage(props))
    expect(getPinDomicilio).not.toHaveBeenCalled()
    expect(ultimasProps()).toMatchObject({ pin: { valor: undefined, sincronizado: true } })
  })

  it('pasa controles, botones configurados (RLS) y su estado', async () => {
    getCurrentUser.mockResolvedValue(usuario('administrador'))
    render(await DomicilioDetallePage(props))
    expect(listBotonesConfigurados).toHaveBeenCalledWith(expect.anything(), null)
    expect(estadoDeEntidades).toHaveBeenCalledWith(expect.anything(), null, 'control', [41])
    expect(ultimasProps()).toMatchObject({ controles: [{ id: 41 }], botonesConfigurados: [0, 2] })
  })

  it.each([
    ['administrador', true],
    ['tesorero', false],
  ])('%s: bloque de acceso con puedeAjustar=%s', async (rol, puede) => {
    getCurrentUser.mockResolvedValue(usuario(rol))
    render(await DomicilioDetallePage(props))
    expect(AccesoForzado).toHaveBeenCalledWith(expect.objectContaining({ domicilioId: 8, puedeAjustar: puede }))
  })

  it('con el permiso pendiente no muestra el "Sincronizado" de la última tarea', async () => {
    vi.mocked(getPermisoDomicilio).mockResolvedValueOnce({ nombre: 'Moroso', pendiente: true })
    vi.mocked(estadoDomicilio).mockResolvedValueOnce({ estado: 'ok', error: null, tareaId: 't1' })
    render(await DomicilioDetallePage(props))
    expect(infoCard.mock.calls.at(-1)![0].sincronizacion).toBeUndefined()
  })

  it('el detalle ya no ofrece eliminar el domicilio (solo desde el listado)', async () => {
    getCurrentUser.mockResolvedValue(usuario('administrador'))
    render(await DomicilioDetallePage(props))
    expect(screen.queryByRole('button', { name: /Eliminar domicilio/i })).not.toBeInTheDocument()
  })

  it('comite no ve el bloque de acceso ni llama la RPC', async () => {
    getCurrentUser.mockResolvedValue(usuario('comite'))
    render(await DomicilioDetallePage(props))
    expect(getEstadoAccesoDomicilio).not.toHaveBeenCalled()
    expect(AccesoForzado).not.toHaveBeenCalled()
  })

  it('vigilancia no tiene detalle de domicilio: 404 sin consultar', async () => {
    getCurrentUser.mockResolvedValue(usuario('vigilancia'))
    await expect(DomicilioDetallePage(props)).rejects.toThrow('NOT_FOUND')
    expect(getDomicilioInfo).not.toHaveBeenCalled()
    expect(getPinDomicilio).not.toHaveBeenCalled()
  })
})

describe('detalle de una cuenta de servicio', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    getDomicilioInfo.mockResolvedValue({
      id: 8, direccion: 'BASURA', medios: ['tarjeta'], id_concepto: null, es_servicio: true, perfil_servicio_nombre: 'Servicios',
    })
    listControles.mockResolvedValue([])
    listBotonesConfigurados.mockResolvedValue([])
    domicilioSincronizado.mockResolvedValue(true)
    estadoDeEntidades.mockResolvedValue(new Map())
    getEstadoAccesoDomicilio.mockResolvedValue({ es_moroso: false, acceso_forzado: null, forzado_por_nombre: null, forzado_en: null })
    getInstalacionDomicilio.mockResolvedValue('inst-1')
    listarPerfilesDe.mockResolvedValue([{ id: 'p1', nombre: 'Servicios' }])
  })

  it('sin cuotas ni pagos; conserva accesos, residentes y acceso forzado', async () => {
    getCurrentUser.mockResolvedValue(usuario('administrador'))
    render(await DomicilioDetallePage(props))
    expect(CuotasSection).not.toHaveBeenCalled()
    expect(PagosExtraSection).not.toHaveBeenCalled()
    expect(AccesosSection).toHaveBeenCalled()
    expect(ResidentesSection).toHaveBeenCalled()
    expect(AccesoForzado).toHaveBeenCalledWith(expect.objectContaining({ domicilioId: 8, puedeAjustar: true }))
  })

  it('el administrador recibe la acción para cambiar el perfil con los perfiles de su panel', async () => {
    getCurrentUser.mockResolvedValue(usuario('administrador'))
    render(await DomicilioDetallePage(props))
    expect(getInstalacionDomicilio).toHaveBeenCalledWith(expect.anything(), 8)
    expect(listarPerfilesDe).toHaveBeenCalledWith('inst-1')
    expect(infoCard.mock.calls.at(-1)![0].accionPerfil).toBeTruthy()
  })

  it('tesorero ve la cuenta pero no puede cambiar el perfil', async () => {
    getCurrentUser.mockResolvedValue(usuario('tesorero'))
    render(await DomicilioDetallePage(props))
    expect(listarPerfilesDe).not.toHaveBeenCalled()
    expect(infoCard.mock.calls.at(-1)![0].accionPerfil).toBeUndefined()
  })

  it('un domicilio normal sigue mostrando cuotas y pagos, sin acción de perfil', async () => {
    getCurrentUser.mockResolvedValue(usuario('administrador'))
    getDomicilioInfo.mockResolvedValue({ id: 8, direccion: 'LAGO 1', medios: [], id_concepto: 1, es_servicio: false })
    render(await DomicilioDetallePage(props))
    expect(CuotasSection).toHaveBeenCalled()
    expect(PagosExtraSection).toHaveBeenCalled()
    expect(getInstalacionDomicilio).not.toHaveBeenCalled()
    expect(infoCard.mock.calls.at(-1)![0].accionPerfil).toBeUndefined()
  })
})

