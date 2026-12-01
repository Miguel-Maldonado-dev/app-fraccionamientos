import { describe, expect, it } from 'vitest'
import { calcularCobro, TARIFA_OMISION } from './calculo'

describe('calcularCobro', () => {
  it('fraccionamiento: sin comisión', () => {
    expect(calcularCobro(850.5, TARIFA_OMISION, 'fraccionamiento')).toEqual({ importe: 85050, comision: 0, total: 85050 })
  })
  it('residente: fórmula con IVA y ceil a centavos', () => {
    // (100000 + 348) / (1 - 0.04176) = 104721.155… → 104722
    expect(calcularCobro(1000, TARIFA_OMISION, 'residente')).toEqual({ importe: 100000, comision: 4722, total: 104722 })
  })
  it('residente: redondeo hacia arriba y sin ruido de coma flotante', () => {
    const r = calcularCobro(0.1 + 0.2, { pct: 0, fijo: 0 }, 'residente')
    expect(r).toEqual({ importe: 30, comision: 0, total: 30 })
    const t = calcularCobro(1, { pct: 0.036, fijo: 0 }, 'residente')
    expect(t.total).toBe(Math.ceil(100 / (1 - 0.036 * 1.16)))
    expect(Number.isInteger(t.comision)).toBe(true)
  })
})
