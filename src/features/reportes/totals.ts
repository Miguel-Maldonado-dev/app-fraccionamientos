export function totalImporte(rows: { importe: number | null }[]): number {
  return rows.reduce((acc, r) => acc + (r.importe ?? 0), 0)
}

type FilaEnLinea = { estado: string | null; importe: number | null; comision_absorbida: number | null }

/**
 * Cobrado (solo registrados), comisiones absorbidas por el fraccionamiento (lo mismo que sus egresos de
 * comisión, incluida la diferencia cuando Stripe cobró más de lo sumado al residente) y neto; los
 * "Por revisar" aparte.
 */
export function totalesEnLinea(rows: FilaEnLinea[]) {
  const registrados = rows.filter((r) => r.estado === 'pagado')
  const revisar = rows.filter((r) => r.estado === 'revisar')
  const cobrado = totalImporte(registrados)
  const comisiones = registrados.reduce(
    (acc, r) => acc + (r.comision_absorbida ?? 0),
    0,
  )
  return {
    cobrado,
    comisiones: Math.round(comisiones * 100) / 100,
    neto: Math.round((cobrado - comisiones) * 100) / 100,
    revisar: { cantidad: revisar.length, importe: totalImporte(revisar) },
  }
}
