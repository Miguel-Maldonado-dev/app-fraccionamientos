import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthorizationError } from '@/lib/auth/require-role'

const requireRole = vi.hoisted(() => vi.fn())
const instalacionDe = vi.hoisted(() => vi.fn())
const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND')
  }),
)
vi.mock('next/navigation', () => ({
  notFound,
  useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/accesos',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/auth/require-role', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/require-role')>()),
  requireRole: (...a: unknown[]) => requireRole(...a),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn().mockResolvedValue({}) }))
vi.mock('@/features/sincronizacion/cola', () => ({ instalacionDe: (...a: unknown[]) => instalacionDe(...a) }))
vi.mock('@/features/sincronizacion/queries', () => ({
  listTareasAbiertas: vi.fn().mockResolvedValue({ filas: [], total: 0, pagina: 1, paginas: 1 }),
  resumenSincronizacion: vi.fn().mockResolvedValue({ pendientes: 0, errores: 0, ultimaOk: null }),
}))
vi.mock('@/features/sincronizacion/actions', () => ({ procesarAhora: vi.fn(), reintentarTarea: vi.fn() }))

const consultarRegistros = vi.hoisted(() => vi.fn())
const opcionesRegistros = vi.hoisted(() => vi.fn())
vi.mock('@/features/registros-acceso/actions', () => ({
  consultarRegistros: (...a: unknown[]) => consultarRegistros(...a),
  opcionesRegistros: (...a: unknown[]) => opcionesRegistros(...a),
}))

const listAperturasVigilancia = vi.hoisted(() => vi.fn())
const listConsultasTelefono = vi.hoisted(() => vi.fn())
vi.mock('@/features/vigilancia/queries', () => ({
  listAperturasVigilancia: (...a: unknown[]) => listAperturasVigilancia(...a),
  listConsultasTelefono: (...a: unknown[]) => listConsultasTelefono(...a),
}))

import AccesosPage from './page'

const props = (sp: Record<string, string> = {}) => ({ searchParams: Promise.resolve(sp) })

beforeEach(() => {
  vi.clearAllMocks()
  requireRole.mockResolvedValue({ roleName: 'administrador', fraccionamientoId: 7 })
  listAperturasVigilancia.mockResolvedValue({ filas: [], total: 0 })
  listConsultasTelefono.mockResolvedValue([])
  consultarRegistros.mockResolvedValue({ ok: true, filas: [], total: 0, pagina: 1, paginas: 0 })
  opcionesRegistros.mockResolvedValue({ domicilios: [], paneles: [] })
  instalacionDe.mockResolvedValue({ fid: 1, instalacionId: 'i' })
})

describe('/accesos', () => {
  it('comité recibe 404', async () => {
    requireRole.mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    await expect(AccesosPage(props())).rejects.toThrow('NEXT_NOT_FOUND')
    expect(notFound).toHaveBeenCalled()
  })

  it('exige administrador o tesorero', async () => {
    render(await AccesosPage(props({ vista: 'sincronizacion' })))
    expect(requireRole).toHaveBeenCalledWith('administrador', 'tesorero')
    expect(screen.getByRole('tab', { name: 'Sincronización' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Procesar ahora' })).toBeInTheDocument()
    expect(consultarRegistros).not.toHaveBeenCalled()
  })

  it('administrador ve Registros por omisión, de su propio fraccionamiento', async () => {
    render(await AccesosPage(props({ desde: '2026-11-13', hasta: '2026-11-13' })))
    expect(screen.getByRole('tab', { name: 'Registros' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Sincronización' })).toBeInTheDocument()
    expect(consultarRegistros).toHaveBeenCalledWith(null, expect.objectContaining({ pagina: 1 }))
    expect(opcionesRegistros).toHaveBeenCalledWith(null)
    expect(screen.getByText('No hay registros con estos filtros.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Procesar ahora' })).not.toBeInTheDocument()
  })

  it('tesorero ve solo la sincronización, sin Registros', async () => {
    requireRole.mockResolvedValue({ roleName: 'tesorero' })
    render(await AccesosPage(props({ vista: 'registros' })))
    expect(screen.queryByRole('tab', { name: 'Registros' })).not.toBeInTheDocument()
    expect(screen.queryByText('Registros')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Procesar ahora' })).toBeInTheDocument()
    expect(consultarRegistros).not.toHaveBeenCalled()
  })

  it('sin instalación muestra el aviso', async () => {
    instalacionDe.mockResolvedValue(null)
    render(await AccesosPage(props({ vista: 'sincronizacion' })))
    expect(screen.getByText('Pide al super admin vincular la instalación de access-core')).toBeInTheDocument()
  })

  it('administrador ve la bitácora de aperturas de vigilancia con filtro de fechas', async () => {
    listAperturasVigilancia.mockResolvedValue({
      total: 1,
      filas: [
        {
          id: 1,
          fecha: '2026-11-30T18:05:00Z',
          guardia: 'Juan Guardia',
          acceso: 'Pluma entrada',
          motivo: 'visita',
          nota: null,
          domicilio: 'Calle 1 #2',
          resultado: 'opened',
        },
      ],
    })
    render(await AccesosPage(props({ vista: 'aperturas', desde: '2026-11-01', hasta: '2026-11-30' })))
    expect(screen.getByRole('tab', { name: 'Aperturas de vigilancia' })).toHaveAttribute('aria-selected', 'true')
    expect(listAperturasVigilancia).toHaveBeenCalledWith(7, { desde: '2026-11-01', hasta: '2026-11-30' })
    expect(screen.getByLabelText('Desde')).toHaveValue('2026-11-01')
    for (const t of ['Juan Guardia', 'Pluma entrada', 'Visita', 'Calle 1 #2', 'Abierto']) {
      expect(screen.getByText(t)).toBeInTheDocument()
    }
    expect(consultarRegistros).not.toHaveBeenCalled()
  })

  it('bitácoras con 500 filas o más avisan que están truncadas', async () => {
    const fila = { id: 1, fecha: '2026-11-30T18:05:00Z', guardia: 'G', acceso: null, motivo: 'visita', nota: null, domicilio: null, resultado: 'opened' }
    listAperturasVigilancia.mockResolvedValue({ total: 800, filas: Array.from({ length: 500 }, (_, i) => ({ ...fila, id: i + 1 })) })
    const { unmount } = render(await AccesosPage(props({ vista: 'aperturas' })))
    expect(screen.getByText('Se muestran las primeras 500; acota el rango de fechas')).toBeInTheDocument()
    unmount()
    listConsultasTelefono.mockResolvedValue(Array.from({ length: 500 }, (_, i) => ({ id: i + 1, fecha: '2026-11-30T18:05:00Z', guardia: null, domicilio: null })))
    render(await AccesosPage(props({ vista: 'consultas' })))
    expect(screen.getByText('Se muestran las primeras 500; acota el rango de fechas')).toBeInTheDocument()
  })

  it('bitácora corta no muestra el aviso de truncado', async () => {
    render(await AccesosPage(props({ vista: 'aperturas' })))
    expect(screen.queryByText(/Se muestran las primeras 500/)).not.toBeInTheDocument()
  })

  it('administrador ve las consultas de teléfono', async () => {
    listConsultasTelefono.mockResolvedValue([{ id: 3, fecha: '2026-11-30T18:05:00Z', guardia: 'Ana', domicilio: 'Calle 9' }])
    render(await AccesosPage(props({ vista: 'consultas' })))
    expect(screen.getByRole('tab', { name: 'Consultas de teléfono' })).toHaveAttribute('aria-selected', 'true')
    expect(listConsultasTelefono).toHaveBeenCalledWith(7, expect.objectContaining({ desde: expect.any(String) }))
    expect(screen.getByText('Ana')).toBeInTheDocument()
    expect(screen.getByText('Calle 9')).toBeInTheDocument()
  })

  it('tesorero no ve las bitácoras de vigilancia', async () => {
    requireRole.mockResolvedValue({ roleName: 'tesorero', fraccionamientoId: 7 })
    render(await AccesosPage(props({ vista: 'aperturas' })))
    expect(screen.queryByRole('tab', { name: 'Aperturas de vigilancia' })).not.toBeInTheDocument()
    expect(listAperturasVigilancia).not.toHaveBeenCalled()
    expect(listConsultasTelefono).not.toHaveBeenCalled()
  })
})
