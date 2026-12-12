import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
vi.mock('next/headers', () => ({ cookies: vi.fn(), headers: vi.fn() }))

import { firmarEstado, hashToken, nuevoToken, urlAutorizacion, verificarEstado } from './oauth'

beforeEach(() => {
  vi.stubEnv('STRIPE_CONNECT_CLIENT_ID', 'ca_test123')
  vi.stubEnv('STRIPE_OAUTH_STATE_SECRET', 'secreto-de-prueba')
})

describe('state OAuth', () => {
  const base = { fid: 7, origen: 'invitacion' as const, nonce: 'abc', invitacionId: 3 }
  it('firma y verifica sin perder datos', () => {
    const e = verificarEstado(firmarEstado(base, 1000), 2000)
    expect(e).toMatchObject(base)
  })
  it('alterado devuelve null', () => {
    const s = firmarEstado(base, 1000)
    const malo = s.slice(0, 5) + (s[5] === 'A' ? 'B' : 'A') + s.slice(6)
    expect(verificarEstado(malo, 2000)).toBeNull()
  })
  it('vencido (más de 30 min) devuelve null', () => {
    const s = firmarEstado(base, 1000)
    expect(verificarEstado(s, 1000 + 30 * 60 * 1000 + 1)).toBeNull()
    expect(verificarEstado(s, 1000 + 29 * 60 * 1000)).not.toBeNull()
  })
  it('formato inválido devuelve null', () => {
    expect(verificarEstado('basura')).toBeNull()
    expect(verificarEstado('a.b.c')).toBeNull()
  })
})

describe('urlAutorizacion', () => {
  it('incluye los parámetros de OAuth', () => {
    const redirect = 'https://x.test/api/stripe/oauth/callback'
    const u = urlAutorizacion('st', redirect)
    expect(u.startsWith('https://connect.stripe.com/oauth/authorize?')).toBe(true)
    expect(u).toContain('response_type=code')
    expect(u).toContain('scope=read_write')
    expect(u).toContain('client_id=ca_test123')
    expect(u).toContain(`redirect_uri=${encodeURIComponent(redirect)}`)
  })
})

describe('tokens', () => {
  it('hashToken es determinista', () => {
    expect(hashToken('a')).toBe(hashToken('a'))
    expect(hashToken('a')).not.toBe(hashToken('b'))
    expect(hashToken('a')).toMatch(/^[0-9a-f]{64}$/)
  })
  it('nuevoToken es único', () => {
    expect(nuevoToken()).not.toBe(nuevoToken())
  })
})
