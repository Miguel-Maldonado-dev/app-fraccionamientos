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
