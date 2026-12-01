// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))

import { AccessCoreError } from './errores'
import { loteControles, loteTarjetas, loteTelefonos, loteTitulares, TIMEOUT_LOTE_MS } from './lotes'
import type { LoteElemento, TarjetaCrear } from './tipos'

const fetchMock = vi.fn()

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

const elemento = (ref: string): LoteElemento<TarjetaCrear> => ({
  ref,
  op: 'create',
  idempotency_key: `k-${ref}`,
  data: { card_code: 1, holder_id: 'h1' },
})

describe('lotes de access-core', () => {
  it('loteTarjetas hace POST con {items} y devuelve la respuesta sin desenvolver', async () => {
    const respuesta = { revision: 7, results: [{ ref: 'a', ok: true, id: 't1' }] }
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(respuesta), { status: 200 }))
    const items = [elemento('a')]
    expect(await loteTarjetas('i1', items)).toEqual(respuesta)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://ac.test/api/v1/installations/i1/cards/batch')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ items }))
  })

  it('espera hasta 60 s por un lote (el timeout normal es de 10 s)', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ revision: 1, results: [] }), { status: 200 }))
    await loteTarjetas('i1', [elemento('a')])
    expect(TIMEOUT_LOTE_MS).toBe(60_000)
    expect(timeout).toHaveBeenCalledWith(60_000)
    timeout.mockRestore()
  })

  it('usa las rutas de titulares y controles', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ revision: 1, results: [] }), { status: 200 }))
    await loteTitulares('i1', [{ ref: 'a', op: 'delete', id: 'h1', idempotency_key: 'k' }])
    await loteControles('i1', [{ ref: 'a', op: 'delete', id: 'c1', idempotency_key: 'k' }])
    expect(fetchMock.mock.calls[0][0]).toBe('https://ac.test/api/v1/installations/i1/holders/batch')
    expect(fetchMock.mock.calls[1][0]).toBe('https://ac.test/api/v1/installations/i1/controls/batch')
  })

  it('loteTelefonos hace POST a /phones/batch con timeout de lote', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ revision: 1, results: [] }), { status: 200 }))
    const items = [{ ref: 'a', op: 'create' as const, idempotency_key: 'k', data: { number: '5512345678', holder_id: 'h1' } }]
    await loteTelefonos('i1', items)
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://ac.test/api/v1/installations/i1/phones/batch')
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ items }))
    expect(timeout).toHaveBeenCalledWith(TIMEOUT_LOTE_MS)
    timeout.mockRestore()
  })

  it('lanza sin llamar a fetch con 0 elementos, 201 elementos o ref repetido', async () => {
    await expect(loteTarjetas('i1', [])).rejects.toThrow('Lote inválido')
    const muchos = Array.from({ length: 201 }, (_, i) => elemento(`r${i}`))
    await expect(loteTarjetas('i1', muchos)).rejects.toThrow('Lote inválido')
    await expect(loteTarjetas('i1', [elemento('a'), elemento('a')])).rejects.toThrow('Lote inválido')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('429 batch_in_progress lanza AccessCoreError con retryAfter', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ code: 'batch_in_progress', message: 'Hay un lote en curso' }), {
        status: 429,
        headers: { 'Retry-After': '3' },
      }),
    )
    const err = await loteTarjetas('i1', [elemento('a')]).catch((e) => e)
    expect(err).toBeInstanceOf(AccessCoreError)
    expect(err.status).toBe(429)
    expect(err.code).toBe('batch_in_progress')
    expect(err.retryAfter).toBe(3)
  })
})
