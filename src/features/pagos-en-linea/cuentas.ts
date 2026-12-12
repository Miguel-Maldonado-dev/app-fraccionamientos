import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import { TARIFA_OMISION, type ComisionACargo, type Tarifa } from './calculo'

type Cliente = SupabaseClient<Database>

export const MSG_STRIPE_ERROR = 'No se pudo comunicar con Stripe. Intenta de nuevo.'

export const MSG_CUENTA_CREADA_OTRO = 'Esta cuenta ya está conectada a WEADMI como cuenta propia de otro fraccionamiento.'
export const MSG_CUENTA_NO_MX = 'La cuenta de Stripe debe ser de México y cobrar en pesos.'
export const MSG_INVITACION_INVALIDA = 'El enlace venció o ya se usó. Pide uno nuevo a la administración.'
export const MSG_OAUTH_CANCELADO = 'Se canceló la conexión con Stripe.'
export const MSG_CUENTA_CONECTADA = 'Cuenta de Stripe conectada.'
export const MSG_YA_CONECTADO = 'Este fraccionamiento ya tiene una cuenta de Stripe conectada.'

export type EstadoStripe = 'sin_conectar' | 'pendiente' | 'activa'
export const ETIQUETA_ESTADO_STRIPE: Record<EstadoStripe, string> = {
  sin_conectar: 'Sin conectar',
  pendiente: 'Pendiente de completar',
  activa: 'Activa',
}

export type OrigenCuenta = 'creada' | 'vinculada'
export type CuentaStripe = {
  cuentaId: string
  cobrosHabilitados: boolean
  comisionACargo: ComisionACargo
  origen: OrigenCuenta
}
export type PagoPorRevisar = {
  id: number
  createdAt: string
  total: number
  detalle: string | null
  paymentIntentId: string | null
}

export const esComisionACargo = (v: unknown): v is ComisionACargo => v === 'fraccionamiento' || v === 'residente'

export function estadoStripe(cuenta: CuentaStripe | null): EstadoStripe {
  if (!cuenta) return 'sin_conectar'
  return cuenta.cobrosHabilitados ? 'activa' : 'pendiente'
}

export async function obtenerCuentaStripe(supabase: Cliente, fraccionamientoId: number): Promise<CuentaStripe | null> {
  const { data, error } = await supabase
    .from('stripe_cuentas')
    .select('cuenta_id, cobros_habilitados, comision_a_cargo, origen')
    .eq('fraccionamiento_id', fraccionamientoId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer la cuenta de Stripe: ${error.message}`)
  if (!data) return null
  return {
    cuentaId: data.cuenta_id,
    cobrosHabilitados: data.cobros_habilitados,
    comisionACargo: esComisionACargo(data.comision_a_cargo) ? data.comision_a_cargo : 'fraccionamiento',
    origen: data.origen === 'vinculada' ? 'vinculada' : 'creada',
  }
}

export async function obtenerTarifaStripe(supabase: Cliente): Promise<Tarifa> {
  const { data, error } = await supabase.from('ajustes_plataforma').select('stripe_pct, stripe_fijo').maybeSingle()
  if (error) throw new Error(`No se pudo leer la tarifa de Stripe: ${error.message}`)
  return data ? { pct: Number(data.stripe_pct), fijo: Number(data.stripe_fijo) } : TARIFA_OMISION
}

/** Intentos en `revisar` (RLS: el fraccionamiento del usuario; `fraccionamientoId` filtra en la consola). */
export async function listPagosPorRevisar(supabase: Cliente, fraccionamientoId?: number): Promise<PagoPorRevisar[]> {
  let q = supabase
    .from('pagos_en_linea')
    .select('id, created_at, total, detalle, payment_intent_id')
    .eq('estado', 'revisar')
  if (fraccionamientoId !== undefined) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await q.order('id', { ascending: false })
  if (error) throw new Error(`No se pudieron leer los pagos en línea: ${error.message}`)
  return (data ?? []).map((p) => ({
    id: p.id,
    createdAt: p.created_at,
    total: Number(p.total),
    detalle: p.detalle,
    paymentIntentId: p.payment_intent_id,
  }))
}
