import 'server-only'
import { randomInt } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'

type Cliente = SupabaseClient<Database>

const BASE62 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
export const LARGO_TOKEN = 16
export const TOKEN_VALIDO = /^[A-Za-z0-9]{16}$/

/** 16 caracteres base62 con `crypto.randomInt` (sin sesgo de módulo, ~95 bits). */
export function generarToken(): string {
  let t = ''
  for (let i = 0; i < LARGO_TOKEN; i++) t += BASE62[randomInt(BASE62.length)]
  return t
}

export type EnlaceQr = { qr_id: string; domicilio_id: number; fraccionamiento_id: number }

/** Devuelve el token del pase; lo crea si no existe (un enlace por `qr_id`, reutilizable). */
export async function obtenerOCrearEnlace(
  admin: Cliente,
  { domicilioId, fraccionamientoId, qrId }: { domicilioId: number; fraccionamientoId: number; qrId: string },
): Promise<string> {
  const existente = async () => {
    const { data, error } = await admin.from('qr_enlaces').select('token').eq('qr_id', qrId).maybeSingle()
    if (error) throw new Error(error.message)
    return data?.token ?? null
  }
  const previo = await existente()
  if (previo) return previo
  const token = generarToken()
  const { error } = await admin
    .from('qr_enlaces')
    .insert({ token, qr_id: qrId, domicilio_id: domicilioId, fraccionamiento_id: fraccionamientoId })
  if (error) {
    // Otra petición lo creó a la vez (único en qr_id): se usa el suyo.
    if (error.code === '23505') {
      const ganador = await existente()
      if (ganador) return ganador
    }
    throw new Error(error.message)
  }
  return token
}

/** Busca un token (formato inválido ⇒ null sin consultar). */
export async function buscarEnlace(admin: Cliente, token: string): Promise<EnlaceQr | null> {
  if (!TOKEN_VALIDO.test(token)) return null
  const { data, error } = await admin
    .from('qr_enlaces')
    .select('qr_id, domicilio_id, fraccionamiento_id')
    .eq('token', token)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data ?? null
}

/** Borra el enlace de un pase (no hace nada si no existe o el id no es uuid). */
export async function borrarEnlace(admin: Cliente, qrId: string, domicilioId?: number): Promise<void> {
  if (!UUID.test(qrId)) return
  let q = admin.from('qr_enlaces').delete().eq('qr_id', qrId)
  if (domicilioId !== undefined) q = q.eq('domicilio_id', domicilioId)
  const { error } = await q
  if (error) throw new Error(error.message)
}

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * URL pública: `PUBLIC_SITE_URL` (sin `/` final). Solo fuera de producción se usa el origen de la
 * petición; en producción es obligatoria para no depender del encabezado Host.
 */
export function urlEnlace(token: string, request: Request): string {
  const configurada = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, '')
  if (!configurada && process.env.NODE_ENV === 'production') throw new Error('Falta PUBLIC_SITE_URL')
  const base = configurada || new URL(request.url).origin
  return `${base}/p/${token}`
}
