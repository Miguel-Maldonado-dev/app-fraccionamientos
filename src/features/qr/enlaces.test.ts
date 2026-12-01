// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { AccessCoreError } from '@/lib/access-core/errores'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/env', () => ({ SUPABASE_URL: 'http://sb', SUPABASE_KEY: 'anon' }))
const ac = { listarQr: vi.fn(), obtenerQr: vi.fn(), crearQr: vi.fn(), revocarQr: vi.fn() }
vi.mock('@/lib/access-core/qr', () => ({
  listarQr: (...a: unknown[]) => ac.listarQr(...a),
  obtenerQr: (...a: unknown[]) => ac.obtenerQr(...a),
  crearQr: (...a: unknown[]) => ac.crearQr(...a),
  revocarQr: (...a: unknown[]) => ac.revocarQr(...a),
}))

import { buscarEnlace, generarToken, obtenerOCrearEnlace, urlEnlace } from './enlaces'
import { enlacePase, revocarPase } from './servicio'

const QR = '11111111-2222-4333-8444-555555555555'
const futuro = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
const PASE = () => ({ id: QR, holder_id: 'tit-1', status: 'active', valid_until: futuro(2) })
const req = () => new Request('http://local:3000/api/app/domicilios/5/qr/x/enlace', { method: 'POST' })

function clientes(enlaces: ReturnType<typeof fakeQuery>[] = [fakeQuery({ data: null }), fakeQuery({})]) {
  const residente = { rpc: vi.fn().mockResolvedValue({ data: { moroso: false }, error: null }) } as never
  const ajeno = { rpc: vi.fn().mockResolvedValue({ data: null, error: { code: '42501', message: 'x' } }) } as never
  const admin = fakeSupabase({
    domicilios: fakeQuery({ data: { titular_id: 'tit-1', fraccionamiento_id: 9, fraccionamientos: { instalacion_id: 'inst-1' } } }),
    domicilio_concepto: fakeQuery({ data: { concepto_id: 1 } }),
    concepto_pago_acceso: fakeQuery({ data: { medios: ['qr'] } }),
    qr_enlaces: enlaces,
  })
  return { residente, ajeno, admin }
}

beforeEach(() => {
  vi.clearAllMocks()
  ac.obtenerQr.mockResolvedValue(PASE())
  ac.revocarQr.mockResolvedValue(undefined)
})
afterEach(() => vi.unstubAllEnvs())

describe('tokens', () => {
  it('16 caracteres base62 distintos', () => {
    const a = generarToken()
    expect(a).toMatch(/^[A-Za-z0-9]{16}$/)
    expect(generarToken()).not.toBe(a)
  })
  it('crea uno nuevo y luego reutiliza', async () => {
    const sel = fakeQuery({ data: null })
    const ins = fakeQuery({})
    const { admin } = clientes([sel, ins])
    const t = await obtenerOCrearEnlace(admin as never, { domicilioId: 5, fraccionamientoId: 9, qrId: QR })
    expect(callsOf(ins, 'insert')[0].args[0]).toEqual({ token: t, qr_id: QR, domicilio_id: 5, fraccionamiento_id: 9 })
    const { admin: a2 } = clientes([fakeQuery({ data: { token: t } })])
    expect(await obtenerOCrearEnlace(a2 as never, { domicilioId: 5, fraccionamientoId: 9, qrId: QR })).toBe(t)
  })
  it('carrera: 23505 usa el token ganador', async () => {
    const { admin } = clientes([fakeQuery({ data: null }), fakeQuery({ error: { code: '23505', message: 'dup' } }), fakeQuery({ data: { token: 'GANADOR' } })])
    expect(await obtenerOCrearEnlace(admin as never, { domicilioId: 5, fraccionamientoId: 9, qrId: QR })).toBe('GANADOR')
  })
  it('buscarEnlace: formato inválido no consulta', async () => {
    const { admin } = clientes()
    expect(await buscarEnlace(admin as never, 'corto')).toBeNull()
    expect(admin.from).not.toHaveBeenCalled()
    const fila = { qr_id: QR, domicilio_id: 5, fraccionamiento_id: 9 }
    const { admin: a2 } = clientes([fakeQuery({ data: fila })])
    expect(await buscarEnlace(a2 as never, 'A'.repeat(16))).toEqual(fila)
  })
  it('URL con PUBLIC_SITE_URL o el origen', () => {
    expect(urlEnlace('T', req())).toBe('http://local:3000/p/T')
    vi.stubEnv('PUBLIC_SITE_URL', 'https://weadmi.com/')
    expect(urlEnlace('T', req())).toBe('https://weadmi.com/p/T')
  })
})

describe('POST enlace', () => {
  it('ok → { url }', async () => {
    vi.stubEnv('PUBLIC_SITE_URL', 'https://weadmi.com')
    const { residente, admin } = clientes()
    const r = await enlacePase(residente, admin as never, 5, QR, req())
    expect(r.status).toBe(200)
    expect((await r.json()).url).toMatch(/^https:\/\/weadmi\.com\/p\/[A-Za-z0-9]{16}$/)
    expect(ac.obtenerQr).toHaveBeenCalledWith('inst-1', QR)
  })
  it('residente ajeno → 403', async () => {
    const { ajeno, admin } = clientes()
    expect((await enlacePase(ajeno, admin as never, 5, QR, req())).status).toBe(403)
  })
  it('pase ajeno → 403', async () => {
    ac.obtenerQr.mockResolvedValue({ ...PASE(), holder_id: 'otro' })
    const { residente, admin } = clientes()
    expect((await enlacePase(residente, admin as never, 5, QR, req())).status).toBe(403)
  })
  it('vencido por status o por fecha → 409', async () => {
    const { residente, admin } = clientes()
    ac.obtenerQr.mockResolvedValue({ ...PASE(), status: 'expired' })
    const r = await enlacePase(residente, admin as never, 5, QR, req())
    expect(r.status).toBe(409)
    expect((await r.json()).error).toBe('El pase ya venció')
    ac.obtenerQr.mockResolvedValue({ ...PASE(), valid_until: futuro(-1) })
    expect((await enlacePase(residente, admin as never, 5, QR, req())).status).toBe(409)
  })
  it('404 de access-core → 404', async () => {
    ac.obtenerQr.mockRejectedValue(new AccessCoreError(404, 'not_found', 'x'))
    const { residente, admin } = clientes()
    expect((await enlacePase(residente, admin as never, 5, QR, req())).status).toBe(404)
  })
  it('access-core caído → 503', async () => {
    ac.obtenerQr.mockRejectedValue(new AccessCoreError(503, 'x', 'x'))
    const { residente, admin } = clientes()
    expect((await enlacePase(residente, admin as never, 5, QR, req())).status).toBe(503)
  })
})

describe('revocar borra el enlace', () => {
  it('borra la fila de qr_enlaces', async () => {
    const del = fakeQuery({})
    const { residente, admin } = clientes([del])
    expect((await revocarPase(residente, admin as never, 5, QR)).status).toBe(204)
    expect(callsOf(del, 'delete')).toHaveLength(1)
    expect(callsOf(del, 'eq')[0].args).toEqual(['qr_id', QR])
  })
  it('también si access-core ya no lo tenía (404 al revocar)', async () => {
    ac.revocarQr.mockRejectedValue(new AccessCoreError(404, 'not_found', 'x'))
    const del = fakeQuery({})
    const { residente, admin } = clientes([del])
    expect((await revocarPase(residente, admin as never, 5, QR)).status).toBe(204)
    expect(callsOf(del, 'delete')).toHaveLength(1)
  })
})
