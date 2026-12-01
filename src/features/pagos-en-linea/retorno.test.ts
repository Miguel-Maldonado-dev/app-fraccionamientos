import { afterEach, describe, expect, it, vi } from 'vitest'
import { retornoValido } from './retorno'

afterEach(() => vi.unstubAllEnvs())

describe('retornoValido', () => {
  it('acepta la dirección de la app instalada y la de Expo Go', () => {
    expect(retornoValido('weadmi://pagos')).toBe('weadmi://pagos')
    expect(retornoValido('exp://192.168.1.220:8081/--/pagos')).toBe('exp://192.168.1.220:8081/--/pagos')
  })
  it('rechaza otros esquemas, valores raros y tipos que no son texto', () => {
    for (const v of ['https://malo.com', 'javascript:alert(1)', 'weadmi://a"b', 'weadmi://' + 'x'.repeat(300), 42, null, undefined]) {
      expect(retornoValido(v)).toBeNull()
    }
  })
  it('sin APP_WEB_ORIGIN no acepta ninguna https', () => {
    vi.stubEnv('APP_WEB_ORIGIN', '')
    expect(retornoValido('https://app.weadmi.com/pagos?retorno=1')).toBeNull()
  })
  it('con APP_WEB_ORIGIN acepta solo https del mismo origen exacto', () => {
    vi.stubEnv('APP_WEB_ORIGIN', 'https://app.weadmi.com')
    const ok = 'https://app.weadmi.com/pagos?retorno=1'
    expect(retornoValido(ok)).toBe(ok)
    for (const v of [
      'https://app.weadmi.com.malo.com/pagos',
      'https://malo.com/pagos',
      'https://app.weadmi.com@malo.com/pagos',
      'https://user:pw@app.weadmi.com/pagos',
      'http://app.weadmi.com/pagos',
      'https://app.weadmi.com:8443/pagos',
      'https://app.weadmi.com/a b',
    ]) {
      expect(retornoValido(v)).toBeNull()
    }
  })
  it('un APP_WEB_ORIGIN http (local) no habilita retornos https', () => {
    vi.stubEnv('APP_WEB_ORIGIN', 'http://localhost:8081')
    expect(retornoValido('https://localhost:8081/pagos')).toBeNull()
  })
})

describe('retornoValido con un origen http de desarrollo', () => {
  it('lo acepta fuera de producción y lo rechaza en producción', () => {
    vi.stubEnv('APP_WEB_ORIGIN', 'http://localhost:8081')
    vi.stubEnv('NODE_ENV', 'development')
    expect(retornoValido('http://localhost:8081/pagos?retorno=1')).toBe('http://localhost:8081/pagos?retorno=1')
    expect(retornoValido('http://localhost:9999/pagos')).toBeNull()
    vi.stubEnv('NODE_ENV', 'production')
    expect(retornoValido('http://localhost:8081/pagos?retorno=1')).toBeNull()
    vi.unstubAllEnvs()
  })
})
