import { expect, test } from 'vitest'
import { pagosEnLineaFiltroSchema } from './schemas'

test('pagosEnLineaFiltroSchema exige fechas válidas y en orden', () => {
  expect(pagosEnLineaFiltroSchema.safeParse({ inicio: '2026-01-01', fin: '2026-01-31' }).success).toBe(true)
  expect(pagosEnLineaFiltroSchema.safeParse({ inicio: '2026-02-01', fin: '2026-01-31' }).success).toBe(false)
  expect(pagosEnLineaFiltroSchema.safeParse({ inicio: undefined, fin: '2026-01-31' }).success).toBe(false)
})
