import { api, ApiError } from './api'
import { mensajeDeCarga } from './use-carga'

export type EstadoQr = 'pending' | 'active' | 'expired'
export type MotivoQr = 'medio' | 'inactivo' | 'sin_instalacion' | 'sin_titular'

export type QrCode = {
  id: string
  holder_id: string
  holder_name: string
  code: number
  label: string
  valid_from: string
  valid_until: string
  max_uses: number
  status: EstadoQr
  created_at: string
  origin: string
}

export type ListaQr = { habilitado: boolean; motivo?: MotivoQr; pases: QrCode[] }
export type NuevoQr = { label: string; valid_from: string; valid_until: string; max_uses: number }

const MENSAJE_NO_LISTO = 'El acceso de tu domicilio aún no está listo'
export const MENSAJES_MOTIVO: Record<MotivoQr, string> = {
  medio: 'La generación de pases no está disponible para tu domicilio',
  inactivo: 'La generación de pases no está disponible para tu domicilio',
  sin_instalacion: MENSAJE_NO_LISTO,
  sin_titular: MENSAJE_NO_LISTO,
}
export const mensajeMotivo = (m?: MotivoQr) => (m && MENSAJES_MOTIVO[m]) || MENSAJE_NO_LISTO

const ruta = (domicilioId: number) => `/api/app/domicilios/${domicilioId}/qr`

export const cargarQr = (domicilioId: number) => api<ListaQr>(ruta(domicilioId))

/** Crea un pase; `llave` es la X-Idempotency-Key (la misma en los reintentos del mismo formulario). */
export const crearQr = (domicilioId: number, datos: NuevoQr, llave: string) =>
  api<QrCode>(ruta(domicilioId), {
    method: 'POST',
    headers: { 'X-Idempotency-Key': llave },
    body: JSON.stringify(datos),
  })

export const revocarQr = (domicilioId: number, qrId: string) =>
  api<void>(`${ruta(domicilioId)}/${encodeURIComponent(qrId)}`, { method: 'DELETE' })

/** Pide el enlace público del pase (el servidor lo firma; no se puede armar en el teléfono). */
export const enlaceQr = (domicilioId: number, qrId: string) =>
  api<{ url: string }>(`${ruta(domicilioId)}/${encodeURIComponent(qrId)}/enlace`, { method: 'POST' })

const dos = (n: number) => String(n).padStart(2, '0')

/** ISO con el desfase local del teléfono (p. ej. `2026-11-27T23:59:00-06:00`), no en Z. */
export function isoLocal(d: Date): string {
  const off = -d.getTimezoneOffset()
  const signo = off >= 0 ? '+' : '-'
  const abs = Math.abs(off)
  return (
    `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}:00` +
    `${signo}${dos(Math.floor(abs / 60))}:${dos(abs % 60)}`
  )
}

/** Fecha y hora local legible (es-MX). */
export const fechaHora = (iso: string | Date) =>
  new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const vigencia = (p: Pick<QrCode, 'valid_from' | 'valid_until'>) => `${fechaHora(p.valid_from)} – ${fechaHora(p.valid_until)}`
const dia = (d: Date) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')
const hora = (d: Date) => `${d.getHours()}:${dos(d.getMinutes())}`

/** Vigencia breve para la lista: "27 nov, 9:00 a 23:59" o "27 nov 9:00 – 28 nov 18:00". */
export function vigenciaCorta(p: Pick<QrCode, 'valid_from' | 'valid_until'>): string {
  const a = new Date(p.valid_from)
  const b = new Date(p.valid_until)
  return a.toDateString() === b.toDateString()
    ? `${dia(a)}, ${hora(a)} a ${hora(b)}`
    : `${dia(a)} ${hora(a)} – ${dia(b)} ${hora(b)}`
}
export const usos = (n: number) => `${n} ${n === 1 ? 'uso' : 'usos'}`

export type ValoresPase = { nombre: string; desde: Date; hasta: Date; usos: string }

/** Valida el formulario; devuelve el mensaje de error o los datos a enviar. */
export function validarPase(v: ValoresPase, ahora: Date = new Date()): { error: string } | { datos: NuevoQr } {
  const label = v.nombre.trim()
  if (!label) return { error: 'Escribe el nombre del pase' }
  if (label.length > 60) return { error: 'El nombre admite hasta 60 caracteres' }
  const { desde, hasta } = v
  if (hasta <= desde) return { error: '"Hasta" debe ser posterior a "Desde"' }
  if (hasta <= ahora) return { error: 'La vigencia debe terminar después de ahora' }
  const n = Number(v.usos)
  if (!/^\d+$/.test(v.usos.trim()) || n < 1 || n > 5) return { error: 'Los usos deben ser de 1 a 5' }
  return { datos: { label, valid_from: isoLocal(desde), valid_until: isoLocal(hasta), max_uses: n } }
}

/** Mensaje de error para crear/revocar: el 503 de access-core trae su propio texto. */
export function mensajeQr(e: unknown): string {
  if (e instanceof ApiError && (e.status === 503 || e.status === 409) && e.mensaje) return e.mensaje
  return mensajeDeCarga(e)
}
