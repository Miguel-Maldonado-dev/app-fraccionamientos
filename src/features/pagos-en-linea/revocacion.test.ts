import { describe, expect, it, vi } from 'vitest'
import { yaNoAutorizada } from './revocacion'

vi.mock('server-only', () => ({}))

describe('yaNoAutorizada', () => {
  it.each(['invalid_client', 'oauth_not_authorized', 'account_invalid'])('código %s', (code) => {
    expect(yaNoAutorizada(Object.assign(new Error('x'), { code }))).toBe(true)
  })
  it('por mensaje', () => {
    expect(yaNoAutorizada(new Error('This application is not connected to account acct_1'))).toBe(true)
  })
  it('otros errores y valores no válidos', () => {
    expect(yaNoAutorizada(new Error('boom'))).toBe(false)
    expect(yaNoAutorizada(Object.assign(new Error('x'), { code: 'rate_limit' }))).toBe(false)
    expect(yaNoAutorizada(null)).toBe(false)
    expect(yaNoAutorizada('texto')).toBe(false)
  })
})
