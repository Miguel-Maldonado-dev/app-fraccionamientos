/** Versión web: Stripe regresa a la PWA en `/pagos?retorno=1`, que lleva a confirmar el pago. */
export const retornoPago = (): string => `${window.location.origin}/pagos?retorno=1`

/**
 * Abre Stripe en la misma pestaña. Resuelve `false`: la página se va y la confirmación ocurre al
 * volver por `/pagos`.
 */
export async function abrirPago(url: string, _retorno: string): Promise<boolean> {
  window.location.assign(url)
  return false
}

const CLAVE_PAGO = 'weadmi_pago_en_curso'

/** Recuerda las cuotas del pago: en la PWA la página se recarga al volver de Stripe. */
export function guardarPagoEnCurso(ids: number[]): void {
  try {
    window.sessionStorage.setItem(CLAVE_PAGO, JSON.stringify(ids))
  } catch {
    // sin almacenamiento: al volver se confirma sin la lista de cuotas
  }
}

/** Devuelve y olvida las cuotas del último pago abierto. */
export function tomarPagoEnCurso(): number[] {
  try {
    const crudo = window.sessionStorage.getItem(CLAVE_PAGO)
    window.sessionStorage.removeItem(CLAVE_PAGO)
    const ids: unknown = crudo ? JSON.parse(crudo) : []
    return Array.isArray(ids) ? ids.filter((n): n is number => Number.isSafeInteger(n) && n > 0) : []
  } catch {
    return []
  }
}
