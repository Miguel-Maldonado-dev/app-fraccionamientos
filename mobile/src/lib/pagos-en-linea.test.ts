import { calcularCobro, cobroDe, cobroDeSesion, pagadas, pagadasEnLinea, pesos, type OpcionesPago } from './pagos-en-linea'

jest.mock('./supabase')

const tarifa = { pct: 0.036, fijo: 3 }

test('comisión del fraccionamiento: total = importe', () => {
  expect(calcularCobro(550, tarifa, 'fraccionamiento')).toEqual({ importe: 55000, comision: 0, total: 55000 })
})

test('comisión del residente: misma fórmula que el servidor', () => {
  // (55000 + 348) / (1 − 0.04176) = 57760.04… ⇒ 57761
  expect(calcularCobro(550, tarifa, 'residente')).toEqual({ importe: 55000, comision: 2761, total: 57761 })
})

test('cobroDe suma solo las elegidas y pagadas detecta las que ya no vienen', () => {
  const o: OpcionesPago = {
    disponible: true,
    comision_a_cargo: 'fraccionamiento',
    tarifa,
    cuotas: [
      { id: 1, concepto: 'M', periodo: 'Nov', importe: 100.1, vencida: false },
      { id: 2, concepto: 'M', periodo: 'Dic', importe: 200.2, vencida: false },
    ],
  }
  expect(cobroDe(o, new Set([2])).total).toBe(20020)
  expect(pagadas(o, [3])).toBe(true)
  expect(pagadas(o, [1, 3])).toBe(false)
  expect(pesos(123456)).toMatch(/\$1,234\.56/)
})

test('pagadasEnLinea exige un pago Tarjeta (en línea) por cada cuota', () => {
  const p = (cuota_id: number, metodo_pago: string) => ({ id: cuota_id, cuota_id, concepto: null, importe: 1, tiene_recibo: true, metodo_pago })
  expect(pagadasEnLinea([p(1, 'Tarjeta (en línea)'), p(2, 'Tarjeta (en línea)')], [1, 2])).toBe(true)
  expect(pagadasEnLinea([p(1, 'Tarjeta (en línea)'), p(2, 'Efectivo')], [1, 2])).toBe(false)
  expect(pagadasEnLinea([], [1])).toBe(false)
})

test('cobroDeSesion pasa los montos del servidor a centavos', () => {
  expect(cobroDeSesion({ importe: 105.13, comision: 7.2, total: 112.33 })).toEqual({ importe: 10513, comision: 720, total: 11233 })
})
