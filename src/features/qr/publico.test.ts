import { AccessCoreError } from '@/lib/access-core/errores'

const { obtenerQr, buscarEnlace, dom } = vi.hoisted(() => ({
  obtenerQr: vi.fn(),
  buscarEnlace: vi.fn(),
  dom: { data: null as unknown, error: null as unknown },
}))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/access-core/qr', () => ({ obtenerQr: (...a: unknown[]) => obtenerQr(...a) }))
vi.mock('./enlaces', async (orig) => ({
  ...(await orig<typeof import('./enlaces')>()),
  buscarEnlace: (...a: unknown[]) => buscarEnlace(...a),
}))
vi.mock('@/lib/supabase/admin', () => {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => dom }
  return { createAdminClient: () => ({ from: () => q }) }
})

import { cargarPasePublico } from './publico'

const TOKEN = 'AbCdEfGh12345678'
const AHORA = new Date('2026-11-27T12:00:00Z')
const QR = {
  id: 'q1',
  holder_id: 'tit-1',
  holder_name: 'Residente',
  code: 123456,
  label: 'Juan Visitante',
  valid_from: '2026-11-27T10:00:00Z',
  valid_until: '2026-11-28T10:00:00Z',
  max_uses: 2,
  status: 'active',
  created_at: '',
  origin: 'cloud',
}

beforeEach(() => {
  obtenerQr.mockReset()
  buscarEnlace.mockReset()
  buscarEnlace.mockResolvedValue({ qr_id: 'q1', domicilio_id: 1, fraccionamiento_id: 2 })
  dom.data = { direccion: 'Calle 1', titular_id: 'tit-1', fraccionamientos: { nombre: 'Lago', instalacion_id: 'inst' } }
  dom.error = null
  obtenerQr.mockResolvedValue(QR)
})

test('formato inválido: no disponible sin consultar', async () => {
  expect(await cargarPasePublico('corto', AHORA)).toEqual({ tipo: 'no_disponible' })
  expect(buscarEnlace).not.toHaveBeenCalled()
})

test('token inexistente', async () => {
  buscarEnlace.mockResolvedValue(null)
  expect(await cargarPasePublico(TOKEN, AHORA)).toEqual({ tipo: 'no_disponible' })
})

test('404 de access-core (revocado)', async () => {
  obtenerQr.mockRejectedValue(new AccessCoreError(404, 'not_found', 'x'))
  expect(await cargarPasePublico(TOKEN, AHORA)).toEqual({ tipo: 'no_disponible' })
})

test('otro error de access-core: error', async () => {
  obtenerQr.mockRejectedValue(new AccessCoreError(503, 'x', 'x'))
  expect(await cargarPasePublico(TOKEN, AHORA)).toEqual({ tipo: 'error' })
})

test('pase vencido (status o fecha)', async () => {
  obtenerQr.mockResolvedValue({ ...QR, status: 'expired' })
  expect(await cargarPasePublico(TOKEN, AHORA)).toEqual({ tipo: 'no_disponible' })
  obtenerQr.mockResolvedValue({ ...QR, valid_until: '2026-11-27T11:00:00Z' })
  expect(await cargarPasePublico(TOKEN, AHORA)).toEqual({ tipo: 'no_disponible' })
})

test('titular distinto', async () => {
  obtenerQr.mockResolvedValue({ ...QR, holder_id: 'otro' })
  expect(await cargarPasePublico(TOKEN, AHORA)).toEqual({ tipo: 'no_disponible' })
})

test('pase válido: datos y SVG, sin ids ni titular', async () => {
  const r = await cargarPasePublico(TOKEN, AHORA)
  expect(r.tipo).toBe('ok')
  if (r.tipo !== 'ok') return
  expect(r.pase).toMatchObject({ nombre: 'Juan Visitante', direccion: 'Calle 1', fraccionamiento: 'Lago', maxUsos: 2 })
  expect(r.pase.svg).toContain('<svg')
  expect(JSON.stringify(r.pase)).not.toMatch(/tit-1|Residente|q1/)
  expect(obtenerQr).toHaveBeenCalledWith('inst', 'q1')
})
