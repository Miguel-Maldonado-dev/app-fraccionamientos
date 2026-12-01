import { uuid } from './uuid.web'

const FORMATO = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

test('sin crypto.randomUUID (http por IP local) genera un UUID v4 con getRandomValues', () => {
  const original = crypto.randomUUID
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true })
  try {
    const a = uuid()
    expect(a).toMatch(FORMATO)
    expect(uuid()).not.toBe(a)
  } finally {
    Object.defineProperty(crypto, 'randomUUID', { value: original, configurable: true })
  }
})
