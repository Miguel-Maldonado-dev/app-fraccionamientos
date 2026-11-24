import { describe, expect, test } from 'vitest'
import { ALFABETO_PASSWORD, generarPassword } from './password'

describe('generarPassword', () => {
  test('10 caracteres del alfabeto sin confundibles', () => {
    for (let i = 0; i < 200; i++) {
      const p = generarPassword()
      expect(p).toHaveLength(10)
      for (const c of p) expect(ALFABETO_PASSWORD).toContain(c)
      expect(p).not.toMatch(/[ILOilo01]/)
    }
  })

  test('no se repite', () => {
    const vistas = new Set(Array.from({ length: 100 }, generarPassword))
    expect(vistas.size).toBe(100)
  })
})
