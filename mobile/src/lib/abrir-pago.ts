import * as Linking from 'expo-linking'
import * as WebBrowser from 'expo-web-browser'

/**
 * Dirección de regreso tras pagar: weadmi://pagos en la app instalada (exp://…/--/pagos en Expo Go).
 */
export const retornoPago = (): string => Linking.createURL('pagos')

/**
 * Abre Stripe en la sesión de regreso (se cierra sola al volver). Resuelve `true`: la pantalla sigue
 * montada y debe confirmar el pago.
 */
export async function abrirPago(url: string, retorno: string): Promise<boolean> {
  await WebBrowser.openAuthSessionAsync(url, retorno)
  return true
}

let pagoEnCurso: number[] = []

/** Recuerda las cuotas del pago que se va a abrir (la pantalla sigue montada en la app instalada). */
export function guardarPagoEnCurso(ids: number[]): void {
  pagoEnCurso = ids
}

/** Devuelve y olvida las cuotas del último pago abierto. */
export function tomarPagoEnCurso(): number[] {
  const ids = pagoEnCurso
  pagoEnCurso = []
  return ids
}
