import 'server-only'
import QRCode from 'qrcode'
import { AccessCoreError } from '@/lib/access-core/errores'
import { obtenerQr } from '@/lib/access-core/qr'
import { createAdminClient } from '@/lib/supabase/admin'
import { buscarEnlace, TOKEN_VALIDO } from './enlaces'

export const MSG_NO_DISPONIBLE = 'Este pase ya no está disponible'
export const MSG_FALLO = 'No se pudo cargar el pase, intenta de nuevo más tarde'

export type PasePublico = {
  nombre: string
  desde: string
  hasta: string
  maxUsos: number
  estado: 'pending' | 'active' | 'expired'
  direccion: string
  fraccionamiento: string
  svg: string
}

export type ResultadoPase = { tipo: 'ok'; pase: PasePublico } | { tipo: 'no_disponible' } | { tipo: 'error' }

/** Carga el pase de un enlace público. Solo expone lo necesario para el conductor (sin ids ni titular). */
export async function cargarPasePublico(token: string, ahora: Date = new Date()): Promise<ResultadoPase> {
  if (!TOKEN_VALIDO.test(token)) return { tipo: 'no_disponible' }
  try {
    const admin = createAdminClient()
    const enlace = await buscarEnlace(admin, token)
    if (!enlace) return { tipo: 'no_disponible' }
    const { data: dom, error } = await admin
      .from('domicilios')
      .select('direccion, titular_id, fraccionamientos(nombre, instalacion_id)')
      .eq('id', enlace.domicilio_id)
      .eq('fraccionamiento_id', enlace.fraccionamiento_id)
      .maybeSingle()
    if (error) throw new Error(error.message)
    const fracc = dom?.fraccionamientos as { nombre: string; instalacion_id: string | null } | null
    if (!dom || !dom.titular_id || !fracc?.instalacion_id) return { tipo: 'no_disponible' }

    let qr
    try {
      qr = await obtenerQr(fracc.instalacion_id, enlace.qr_id)
    } catch (e) {
      if (e instanceof AccessCoreError && e.status === 404) return { tipo: 'no_disponible' }
      return { tipo: 'error' }
    }
    if (qr.holder_id !== dom.titular_id) return { tipo: 'no_disponible' }
    if (qr.status === 'expired' || new Date(qr.valid_until).getTime() <= ahora.getTime()) {
      return { tipo: 'no_disponible' }
    }
    const svg = await QRCode.toString(String(qr.code), {
      type: 'svg',
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
    })
    return {
      tipo: 'ok',
      pase: {
        nombre: qr.label,
        desde: qr.valid_from,
        hasta: qr.valid_until,
        maxUsos: qr.max_uses,
        estado: qr.status,
        direccion: dom.direccion,
        fraccionamiento: fracc.nombre,
        svg,
      },
    }
  } catch {
    return { tipo: 'error' }
  }
}
