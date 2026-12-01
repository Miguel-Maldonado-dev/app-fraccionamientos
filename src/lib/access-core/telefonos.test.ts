// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { borrarTelefono, crearTelefono, editarTelefono, listarTelefonos } from './telefonos'

const fetchMock = vi.fn()
const ok = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const B = 'https://ac.test/api/v1/installations/i1/phones'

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

describe('teléfonos', () => {
  it('crearTelefono hace POST con el cuerpo y la Idempotency-Key', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: { id: 't1' }, revision: 1 }, 201))
    const cuerpo = { number: '5512345678', holder_id: 'h1', description: 'Casa' }
    expect(await crearTelefono('i1', cuerpo, 'k1')).toEqual({ id: 't1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(B)
    expect(init.method).toBe('POST')
    expect(JSON.parse(init.body)).toEqual(cuerpo)
    expect(init.headers['Idempotency-Key']).toBe('k1')
  })

  it('editarTelefono hace PATCH a /phones/{id}', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: { id: 't1' }, revision: 2 }))
    await editarTelefono('i1', 't1', { number: '5587654321' }, 'k2')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${B}/t1`)
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(init.body)).toEqual({ number: '5587654321' })
    expect(init.headers['Idempotency-Key']).toBe('k2')
  })

  it('borrarTelefono hace DELETE sin cuerpo', async () => {
    fetchMock.mockResolvedValueOnce(ok({ data: { id: 't1' }, revision: 3 }))
    await borrarTelefono('i1', 't1', 'k3')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe(`${B}/t1`)
    expect(init.method).toBe('DELETE')
    expect(init.body).toBeUndefined()
    expect(init.headers['Idempotency-Key']).toBe('k3')
  })

  it('listarTelefonos hace GET, con ?numbers= separado por comas si se pasan', async () => {
    fetchMock.mockResolvedValue(ok({ data: [{ id: 't1' }] }))
    expect(await listarTelefonos('i1')).toEqual([{ id: 't1' }])
    await listarTelefonos('i1', ['5512345678', '5587654321'])
    expect(fetchMock.mock.calls[0][0]).toBe(B)
    expect(fetchMock.mock.calls[0][1].method).toBe('GET')
    expect(fetchMock.mock.calls[1][0]).toBe(`${B}?numbers=5512345678,5587654321`)
  })
})
