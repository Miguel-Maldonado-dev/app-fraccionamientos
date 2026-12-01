import { NextRequest, NextResponse } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase/proxy', () => ({ updateSession: vi.fn(async () => NextResponse.next()) }))
import { proxy } from './proxy'

const ORIGEN = 'https://app.weadmi.com'
const pedir = (metodo: string, origin?: string, ruta = '/api/app/yo') =>
  proxy(new NextRequest(`http://localhost:3000${ruta}`, { method: metodo, headers: origin ? { origin } : {} }))

beforeEach(() => vi.stubEnv('APP_WEB_ORIGIN', ORIGEN))
afterEach(() => vi.unstubAllEnvs())

describe('CORS de /api/app', () => {
  it('OPTIONS desde el origen permitido: 204 con los encabezados', async () => {
    const r = await pedir('OPTIONS', ORIGEN)
    expect(r.status).toBe(204)
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGEN)
    const permitidos = r.headers.get('access-control-allow-headers') ?? ''
    for (const h of ['Authorization', 'Content-Type', 'X-Device-Id', 'X-Device-Name', 'X-Idempotency-Key']) {
      expect(permitidos).toContain(h)
    }
  })
  it('petición normal desde el origen permitido lleva Allow-Origin', async () => {
    const r = await pedir('GET', ORIGEN)
    expect(r.headers.get('access-control-allow-origin')).toBe(ORIGEN)
  })
  it('origen no permitido: sin encabezados CORS', async () => {
    for (const metodo of ['OPTIONS', 'GET']) {
      const r = await pedir(metodo, 'https://malo.com')
      expect(r.headers.get('access-control-allow-origin')).toBeNull()
      expect(r.headers.get('access-control-allow-headers')).toBeNull()
    }
  })
  it('sin Origin: sin encabezados CORS', async () => {
    expect((await pedir('GET')).headers.get('access-control-allow-origin')).toBeNull()
  })
  it('sin APP_WEB_ORIGIN nadie recibe CORS', async () => {
    vi.stubEnv('APP_WEB_ORIGIN', '')
    for (const metodo of ['OPTIONS', 'GET']) {
      expect((await pedir(metodo, ORIGEN)).headers.get('access-control-allow-origin')).toBeNull()
    }
  })
  it('otras rutas no reciben CORS', async () => {
    expect((await pedir('GET', ORIGEN, '/api/stripe/webhook')).headers.get('access-control-allow-origin')).toBeNull()
  })
})
