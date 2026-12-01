// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeQuery, fakeSupabase } from '@/test/fake-query'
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

import { crearPase, listarPases, revocarPase } from './servicio'

const LLAVE = '11111111-2222-4333-8444-555555555555'
const PASE = { id: 'q1', holder_id: 'tit-1', label: 'Visita' }

function clientes({
  ajeno = false,
  moroso = false,
  medios = ['qr'] as string[],
  instalacion = 'inst-1' as string | null,
  titular = 'tit-1' as string | null,
} = {}) {
  const rpc = vi
    .fn()
    .mockResolvedValue(ajeno ? { data: null, error: { code: '42501', message: 'No autorizado' } } : { data: { moroso }, error: null })
  const residente = { rpc } as never
  const admin = fakeSupabase({
    domicilios: fakeQuery({ data: { titular_id: titular, fraccionamientos: { instalacion_id: instalacion } } }),
    domicilio_concepto: fakeQuery({ data: { concepto_id: 1 } }),
    concepto_pago_acceso: fakeQuery({ data: { medios } }),
  }) as never
  return [residente, admin] as const
}

const futuro = (h: number) => new Date(Date.now() + h * 3600_000).toISOString()
const cuerpoOk = () => ({ label: 'Visita', valid_from: futuro(0), valid_until: futuro(2), max_uses: 1 })
const req = (body: unknown, llave: string | null = LLAVE) =>
  new Request('http://x', {
    method: 'POST',
    headers: llave ? { 'X-Idempotency-Key': llave } : {},
    body: JSON.stringify(body),
  })
const json = async (r: Response) => ({ status: r.status, body: r.status === 204 ? null : await r.json() })

beforeEach(() => {
  vi.clearAllMocks()
  ac.listarQr.mockResolvedValue([PASE])
  ac.crearQr.mockResolvedValue(PASE)
  ac.obtenerQr.mockResolvedValue(PASE)
  ac.revocarQr.mockResolvedValue(undefined)
})

describe('GET', () => {
  it('habilitado lista pases', async () => {
    expect(await json(await listarPases(...clientes(), 5))).toEqual({ status: 200, body: { habilitado: true, pases: [PASE] } })
    expect(ac.listarQr).toHaveBeenCalledWith('inst-1', 'tit-1')
  })
  it('residente de otro domicilio → 403', async () => {
    expect((await listarPases(...clientes({ ajeno: true }), 5)).status).toBe(403)
    expect(ac.listarQr).not.toHaveBeenCalled()
  })
  it('medio ausente: lista igual con motivo medio', async () => {
    expect((await json(await listarPases(...clientes({ medios: ['pin'] }), 5))).body).toEqual({
      habilitado: false, motivo: 'medio', pases: [PASE],
    })
  })
  it('sin instalación: pases vacíos', async () => {
    expect((await json(await listarPases(...clientes({ instalacion: null }), 5))).body).toEqual({
      habilitado: false, motivo: 'sin_instalacion', pases: [],
    })
    expect(ac.listarQr).not.toHaveBeenCalled()
  })
  it('sin titular', async () => {
    expect((await json(await listarPases(...clientes({ titular: null }), 5))).body.motivo).toBe('sin_titular')
  })
  it('inactivo', async () => {
    expect((await json(await listarPases(...clientes({ moroso: true }), 5))).body.motivo).toBe('inactivo')
  })
  it('error de red → 503', async () => {
    ac.listarQr.mockRejectedValue(new AccessCoreError(0, 'network_error', 'x'))
    expect((await listarPases(...clientes(), 5)).status).toBe(503)
  })
})

describe('POST', () => {
  it('crea con la llave compuesta', async () => {
    const b = cuerpoOk()
    expect(await json(await crearPase(...clientes(), 5, req(b)))).toEqual({ status: 201, body: PASE })
    expect(ac.crearQr).toHaveBeenCalledWith('inst-1', { holder_id: 'tit-1', ...b }, `qr:5:${LLAVE}`)
  })
  it('misma llave en reintentos', async () => {
    await crearPase(...clientes(), 5, req(cuerpoOk()))
    await crearPase(...clientes(), 5, req(cuerpoOk()))
    expect(ac.crearQr.mock.calls[0][2]).toBe(ac.crearQr.mock.calls[1][2])
  })
  it('sin llave → 400', async () => {
    expect((await crearPase(...clientes(), 5, req(cuerpoOk(), null))).status).toBe(400)
  })
  it('ajeno → 403', async () => {
    expect((await crearPase(...clientes({ ajeno: true }), 5, req(cuerpoOk()))).status).toBe(403)
  })
  it('medio ausente → 403', async () => {
    expect((await crearPase(...clientes({ medios: [] }), 5, req(cuerpoOk()))).status).toBe(403)
    expect(ac.crearQr).not.toHaveBeenCalled()
  })
  it('inactivo → 403', async () => {
    expect((await crearPase(...clientes({ moroso: true }), 5, req(cuerpoOk()))).status).toBe(403)
  })
  it('sin instalación → 409', async () => {
    expect((await crearPase(...clientes({ instalacion: null }), 5, req(cuerpoOk()))).status).toBe(409)
  })
  it.each([
    ['valid_until pasado', { valid_from: futuro(-3), valid_until: futuro(-1) }],
    ['valid_until antes de valid_from', { valid_from: futuro(3), valid_until: futuro(2) }],
    ['label 61', { label: 'x'.repeat(61) }],
    ['label vacío', { label: '  ' }],
    ['max_uses 6', { max_uses: 6 }],
    ['max_uses 0', { max_uses: 0 }],
    ['fecha sin zona', { valid_until: '2099-01-01T10:00:00' }],
  ])('%s → 400', async (_n, cambio) => {
    expect((await crearPase(...clientes(), 5, req({ ...cuerpoOk(), ...cambio }))).status).toBe(400)
    expect(ac.crearQr).not.toHaveBeenCalled()
  })
  it('label de 60 pasa', async () => {
    expect((await crearPase(...clientes(), 5, req({ ...cuerpoOk(), label: 'x'.repeat(60) }))).status).toBe(201)
  })
  it('error de red → 503', async () => {
    ac.crearQr.mockRejectedValue(new AccessCoreError(0, 'timeout', 'x'))
    expect((await crearPase(...clientes(), 5, req(cuerpoOk()))).status).toBe(503)
  })
})

describe('DELETE', () => {
  it('revoca el propio → 204', async () => {
    expect((await revocarPase(...clientes(), 5, 'q1')).status).toBe(204)
    expect(ac.revocarQr).toHaveBeenCalledWith('inst-1', 'q1', 'qr-revocar:5:q1')
  })
  it('pase ajeno → 403', async () => {
    ac.obtenerQr.mockResolvedValue({ ...PASE, holder_id: 'otro' })
    expect((await revocarPase(...clientes(), 5, 'q1')).status).toBe(403)
    expect(ac.revocarQr).not.toHaveBeenCalled()
  })
  it('residente ajeno → 403', async () => {
    expect((await revocarPase(...clientes({ ajeno: true }), 5, 'q1')).status).toBe(403)
  })
  it('404 → 204 sin revocar', async () => {
    ac.obtenerQr.mockRejectedValue(new AccessCoreError(404, 'not_found', 'x'))
    expect((await revocarPase(...clientes(), 5, 'q1')).status).toBe(204)
    expect(ac.revocarQr).not.toHaveBeenCalled()
  })
  it('medio deshabilitado igual revoca', async () => {
    expect((await revocarPase(...clientes({ medios: [] }), 5, 'q1')).status).toBe(204)
  })
})
