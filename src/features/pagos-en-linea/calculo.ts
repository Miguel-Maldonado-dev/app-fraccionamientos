export type Tarifa = { pct: number; fijo: number }
export type ComisionACargo = 'fraccionamiento' | 'residente'
export type Cobro = { importe: number; comision: number; total: number }

export const IVA = 1.16
export const TARIFA_OMISION: Tarifa = { pct: 0.036, fijo: 3 }

const aCentavos = (pesos: number) => Math.round(pesos * 100)

/**
 * Cobro en centavos enteros a partir del importe en pesos (§4.2). Si la comisión la paga el
 * residente: `total = ceil_centavos((importe + fijo·1.16) / (1 − pct·1.16))` y `comision = total − importe`.
 * Si la absorbe el fraccionamiento: `comision = 0` y `total = importe`.
 */
export function calcularCobro(importe: number, tarifa: Tarifa, aCargo: ComisionACargo): Cobro {
  const importeC = aCentavos(importe)
  if (aCargo !== 'residente') return { importe: importeC, comision: 0, total: importeC }
  const fijoC = tarifa.fijo * 100 * IVA
  const divisor = 1 - tarifa.pct * IVA
  // Se redondea a 6 decimales antes del ceil para evitar que el ruido de coma flotante sume 1 centavo.
  const total = Math.ceil(Number(((importeC + fijoC) / divisor).toFixed(6)))
  return { importe: importeC, comision: total - importeC, total }
}

export const centavosAPesos = (c: number) => c / 100
