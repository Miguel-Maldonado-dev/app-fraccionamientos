// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { crearQr, listarQr, obtenerQr, revocarQr } from './qr'

const fetchMock = vi.fn()
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const B = 'https://ac.test/api/v1/installations/i1/qr-codes'
const qr = {
  id: 'q1', holder_id: 'h1', holder_name: 'Ana', code: 4000001, label: 'Visita', valid_from: '2026-12-01T15:00:00Z',
  valid_until: '2026-12-01T20:00:00Z', max_uses: 1, status: 'pending', created_at: '2026-11-27T00:00:00Z', origin: 'cloud',
}

beforeEach(() => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('ACCESS_CORE_API_URL', 'https://ac.test/api/v1')
  vi.stubEnv('ACCESS_CORE_API_KEY', 'acc_x')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('códigos QR', () => {
  it('listarQr hace GET con ?holder_id=', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: [qr] }))
    expect(await listarQr('i1', 'h1')).toEqual([qr])
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${B}?holder_id=h1`)
    expect(init.method).toBe('GET')
  })

  it('obtenerQr hace GET a /qr-codes/{id}', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: qr }))
    expect(await obtenerQr('i1', 'q1')).toEqual(qr)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${B}/q1`)
    expect(init.method).toBe('GET')
  })

  it('crearQr hace POST con el cuerpo y la Idempotency-Key y devuelve el QR', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: qr }, 201))
    const cuerpo = { holder_id: 'h1', label: 'Visita', valid_from: '2026-12-01T09:00:00-06:00', valid_until: '2026-12-01T14:00:00-06:00', max_uses: 1 }
    expect(await crearQr('i1', cuerpo, 'k1')).toEqual(qr)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(B)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual(cuerpo)
    expect(init.headers['Idempotency-Key']).toBe('k1')
  })

  it('revocarQr hace DELETE con la llave y tolera el 204 sin cuerpo', async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(revocarQr('i1', 'q1', 'k2')).resolves.toBeUndefined()
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${B}/q1`)
    expect(init.method).toBe('DELETE')
    expect(init.headers['Idempotency-Key']).toBe('k2')
  })
})
