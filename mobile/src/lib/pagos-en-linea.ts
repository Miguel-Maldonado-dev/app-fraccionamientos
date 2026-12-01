import { api } from './api'
import { supabase } from './supabase'

export type Tarifa = { pct: number; fijo: number }
export type ComisionACargo = 'fraccionamiento' | 'residente'
export type CuotaPagable = {
  id: number
  concepto: string
  periodo: string
  /** Pesos; ya incluye recargo y descuento. */
  importe: number
  vencida: boolean
  /** Tiene un intento de pago abierto: no se puede volver a elegir. */
  en_proceso?: boolean
}
export type OpcionesPago = {
  disponible: boolean
  comision_a_cargo: ComisionACargo
  tarifa: Tarifa
  cuotas: CuotaPagable[]
}
export type Cobro = { importe: number; comision: number; total: number }

export const IVA = 1.16
export const AVISO_COMISION = 'Incluye la comisión del procesador de pagos'
export const ETIQUETA_COMISION = 'Comisión por pago en línea'
export const MSG_EN_PROCESO = 'Ya hay un pago en proceso para alguna de estas cuotas'
export const PAGO_REGISTRADO = 'Pago registrado'
export const CONFIRMANDO = 'Estamos confirmando tu pago'
export const REINTENTOS_CONFIRMACION = 5
export const ESPERA_CONFIRMACION_MS = 3000

export const cargarOpciones = (domicilioId: number) => api<OpcionesPago>(`/api/app/domicilios/${domicilioId}/pagos/opciones`)

/** Respuesta de `/sesion`: montos en pesos que cobra la sesión creada o reutilizada. */
export type SesionPago = { url: string; expira: string; importe: number; comision: number; total: number }

/** `retorno`: dirección de la app a la que vuelve la página de éxito (sesión de regreso del navegador). */
export const crearSesionPago = (domicilioId: number, cuotaIds: number[], retorno?: string) =>
  api<SesionPago>(`/api/app/domicilios/${domicilioId}/pagos/sesion`, {
    method: 'POST',
    body: JSON.stringify({ cuota_ids: cuotaIds, ...(retorno ? { retorno } : {}) }),
  })

/** Igual que el servidor: centavos enteros; con comisión del residente `ceil((importe + fijo·1.16) / (1 − pct·1.16))`. */
export function calcularCobro(importePesos: number, tarifa: Tarifa, aCargo: ComisionACargo): Cobro {
  const importe = Math.round(importePesos * 100)
  if (aCargo !== 'residente' || importe === 0) return { importe, comision: 0, total: importe }
  const total = Math.ceil(Number(((importe + tarifa.fijo * 100 * IVA) / (1 - tarifa.pct * IVA)).toFixed(6)))
  return { importe, comision: total - importe, total }
}

/** Cobro de las cuotas elegidas (la comisión se calcula sobre la suma, como en el servidor). */
export function cobroDe(opciones: OpcionesPago, ids: ReadonlySet<number>): Cobro {
  const suma = opciones.cuotas.filter((c) => ids.has(c.id)).reduce((s, c) => s + Math.round(c.importe * 100), 0)
  return calcularCobro(suma / 100, opciones.tarifa, opciones.comision_a_cargo)
}

const formato = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
export const pesos = (centavos: number) => formato.format(centavos / 100)

/** Cuotas que se pueden elegir (sin intento abierto). */
/**
 * Selección inicial: si hay un pago iniciado (sesión abierta), sus cuotas, para retomarlo con el mismo
 * enlace; si no, todas las pendientes.
 */
export function seleccionInicial(o: OpcionesPago): number[] {
  const enProceso = o.cuotas.filter((c) => c.en_proceso)
  return (enProceso.length ? enProceso : o.cuotas).map((c) => c.id)
}

/** Las cuotas pagadas ya no vienen en las opciones. */
export const pagadas = (o: OpcionesPago, ids: readonly number[]) => ids.every((id) => !o.cuotas.some((c) => c.id === id))

export const METODO_EN_LINEA = 'Tarjeta (en línea)'
export const NO_CONFIRMADO = 'No pudimos confirmar tu pago. Si se cobró, el administrador lo revisará.'
export const totalCambio = (centavos: number) => `El total cambió a ${pesos(centavos)}. Revisa y vuelve a tocar Pagar.`

/** Cobro en centavos a partir de la respuesta de `/sesion`. */
export const cobroDeSesion = (s: Pick<SesionPago, 'importe' | 'comision' | 'total'>): Cobro => ({
  importe: Math.round(Number(s.importe) * 100),
  comision: Math.round(Number(s.comision) * 100),
  total: Math.round(Number(s.total) * 100),
})

/** true si cada cuota tiene un pago registrado por el pago en línea (no por otro medio). */
export const pagadasEnLinea = (pagos: readonly PagoRegistrado[], ids: readonly number[]) =>
  ids.every((id) => pagos.some((p) => p.cuota_id === id && p.metodo_pago === METODO_EN_LINEA))

export const CONFIRMACION_TARDIA =
  'Tu pago puede tardar unos minutos en reflejarse. Si ya se cobró, se registrará automáticamente.'

export type PagoRegistrado = {
  id: number
  cuota_id: number
  concepto: string | null
  importe: number | null
  tiene_recibo: boolean | null
  metodo_pago: string | null
}

/** Pagos de las cuotas recién pagadas (vista `pagos_info`, RLS del residente), para "Ver recibo". */
export async function cargarPagosDeCuotas(domicilioId: number, cuotaIds: number[]): Promise<PagoRegistrado[]> {
  const { data, error } = await supabase
    .from('pagos_info')
    .select('id, cuota_id, concepto, importe, tiene_recibo, metodo_pago')
    .eq('domicilio_id', domicilioId)
    .in('cuota_id', cuotaIds)
    .order('id', { ascending: true })
  if (error) throw new Error('No se pudo cargar la información, intenta de nuevo')
  return (data ?? []) as PagoRegistrado[]
}
