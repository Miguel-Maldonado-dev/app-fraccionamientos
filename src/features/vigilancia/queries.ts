import 'server-only'
import { LIMITE_BITACORA } from './limites'
import { listarQrInstalacion } from '@/lib/access-core/qr'
import type { QrCode } from '@/lib/access-core/tipos'
import { TIME_ZONE } from '@/lib/constants'
import { todayISO } from '@/lib/dates'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * Datos del Inicio de vigilancia y de las bitácoras del administrador (spec 2026-11-30 §4.5–4.6).
 * Usan service-role: quien llama ya validó el rol en el servidor y todo se filtra por `fid`.
 */

/** Minutos de diferencia entre la zona de la app y UTC en el instante `t`. */
function offsetMin(t: number): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TIME_ZONE,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(t))
      .map((x) => [x.type, x.value]),
  )
  const local = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return Math.round((local - Math.floor(t / 1000) * 1000) / 60_000)
}

/** Instante UTC (ISO) de las 00:00 del día `aaaa-mm-dd` en la zona de la app. */
export function inicioDelDia(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  const guess = Date.UTC(a, m - 1, d)
  return new Date(guess - offsetMin(guess) * 60_000).toISOString()
}

/** Día siguiente de `aaaa-mm-dd`. */
export function diaSiguiente(fecha: string): string {
  const [a, m, d] = fecha.split('-').map(Number)
  return new Date(Date.UTC(a, m - 1, d + 1)).toISOString().slice(0, 10)
}

export type AperturaBitacora = {
  id: number
  fecha: string
  guardia: string | null
  acceso: string | null
  motivo: string | null
  nota: string | null
  domicilio: string | null
  resultado: string
}

type Rango = { desde: string; hasta: string }

/** Aperturas de vigilancia del fraccionamiento (opcionalmente de un guardia), más recientes primero. */
export async function listAperturasVigilancia(
  fid: number,
  rango: Rango,
  opts: { userId?: string; limite?: number } = {},
): Promise<{ filas: AperturaBitacora[]; total: number }> {
  const admin = createAdminClient()
  let q = admin
    .from('aperturas_remotas')
    .select('id, created_at, user_id, boton_id, salida_nombre, domicilio_id, motivo, nota, resultado', { count: 'exact' })
    .eq('fraccionamiento_id', fid)
    .eq('origen', 'vigilancia')
    .gte('created_at', inicioDelDia(rango.desde))
    .lt('created_at', inicioDelDia(diaSiguiente(rango.hasta)))
    .order('created_at', { ascending: false })
    .limit(opts.limite ?? LIMITE_BITACORA)
  if (opts.userId) q = q.eq('user_id', opts.userId)
  const { data, error, count } = await q
  if (error) throw new Error(error.message)
  const filas = data ?? []

  const ids = <T,>(xs: (T | null)[]) => [...new Set(xs.filter((x): x is T => x != null))]
  const [botones, domicilios, perfiles] = await Promise.all([
    nombres(admin, 'app_botones', 'nombre', ids(filas.filter((f) => !f.salida_nombre).map((f) => f.boton_id)), fid),
    nombres(admin, 'domicilios', 'direccion', ids(filas.map((f) => f.domicilio_id)), fid),
    opts.userId ? Promise.resolve(new Map<string, string>()) : nombresPerfiles(admin, ids(filas.map((f) => f.user_id))),
  ])
  return {
    total: count ?? filas.length,
    filas: filas.map((f) => ({
      id: f.id,
      fecha: f.created_at,
      guardia: perfiles.get(f.user_id) ?? null,
      // Registros nuevos guardan el nombre de la salida; los viejos, solo el botón de la app.
      acceso: f.salida_nombre ?? (f.boton_id != null ? (botones.get(f.boton_id) ?? null) : null),
      motivo: f.motivo,
      nota: f.nota,
      domicilio: f.domicilio_id != null ? (domicilios.get(f.domicilio_id) ?? null) : null,
      resultado: f.resultado,
    })),
  }
}

export type ConsultaTelefono = { id: number; fecha: string; guardia: string | null; domicilio: string | null }

/** Consultas de teléfono de vigilancia del fraccionamiento, más recientes primero. */
export async function listConsultasTelefono(fid: number, rango: Rango): Promise<ConsultaTelefono[]> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('consultas_telefono_vigilancia')
    .select('id, created_at, user_id, domicilio_id')
    .eq('fraccionamiento_id', fid)
    .gte('created_at', inicioDelDia(rango.desde))
    .lt('created_at', inicioDelDia(diaSiguiente(rango.hasta)))
    .order('created_at', { ascending: false })
    .limit(LIMITE_BITACORA)
  if (error) throw new Error(error.message)
  const filas = data ?? []
  const [domicilios, perfiles] = await Promise.all([
    nombres(admin, 'domicilios', 'direccion', [...new Set(filas.map((f) => f.domicilio_id))], fid),
    nombresPerfiles(admin, [...new Set(filas.map((f) => f.user_id))]),
  ])
  return filas.map((f) => ({
    id: f.id,
    fecha: f.created_at,
    guardia: perfiles.get(f.user_id) ?? null,
    domicilio: domicilios.get(f.domicilio_id) ?? null,
  }))
}

type Admin = ReturnType<typeof createAdminClient>

async function nombres(
  admin: Admin,
  tabla: 'app_botones' | 'domicilios',
  campo: 'nombre' | 'direccion',
  ids: number[],
  fid: number,
): Promise<Map<number, string>> {
  if (!ids.length) return new Map()
  const { data, error } = await admin.from(tabla).select(`id, ${campo}`).in('id', ids).eq('fraccionamiento_id', fid)
  if (error) throw new Error(error.message)
  return new Map(((data ?? []) as unknown as Record<string, unknown>[]).map((r) => [r.id as number, String(r[campo])]))
}

async function nombresPerfiles(admin: Admin, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const { data, error } = await admin.from('perfiles').select('id, nombre').in('id', ids)
  if (error) throw new Error(error.message)
  return new Map((data ?? []).map((r) => [r.id, r.nombre]))
}

export type PaseVigente = { id: string; domicilio: string | null; nombre: string; hasta: string }
export type PasesHoy = { ok: true; pases: PaseVigente[] } | { ok: false }

/**
 * Pases QR del fraccionamiento vigentes hoy (access-core, sin `holder_id`): activos que no han
 * vencido y pendientes que empiezan hoy. El titular se traduce a su domicilio (`domicilios.titular_id`).
 * Si no hay instalación o access-core falla, devuelve `{ ok: false }`.
 */
export async function pasesQrVigentesHoy(fid: number, ahora = new Date()): Promise<PasesHoy> {
  try {
    const admin = createAdminClient()
    const { data: fracc, error } = await admin.from('fraccionamientos').select('instalacion_id').eq('id', fid).maybeSingle()
    if (error) throw new Error(error.message)
    const inst = fracc?.instalacion_id
    if (!inst) return { ok: false }
    const [activos, pendientes] = await Promise.all([
      listarQrInstalacion(inst, 'active'),
      listarQrInstalacion(inst, 'pending'),
    ])
    const finHoy = Date.parse(inicioDelDia(diaSiguiente(todayISO())))
    const t = ahora.getTime()
    const vigentes = [...activos, ...pendientes].filter(
      (q: QrCode) =>
        (q.status === 'active' || q.status === 'pending') &&
        Date.parse(q.valid_from) < finHoy &&
        Date.parse(q.valid_until) > t,
    )
    const holders = [...new Set(vigentes.map((q) => q.holder_id))]
    const porTitular = new Map<string, string>()
    if (holders.length) {
      const { data: doms, error: eDoms } = await admin
        .from('domicilios')
        .select('direccion, titular_id')
        .eq('fraccionamiento_id', fid)
        .in('titular_id', holders)
      if (eDoms) throw new Error(eDoms.message)
      for (const d of doms ?? []) if (d.titular_id) porTitular.set(d.titular_id, d.direccion)
    }
    return {
      ok: true,
      pases: vigentes
        .sort((a, b) => Date.parse(a.valid_until) - Date.parse(b.valid_until))
        .map((q) => ({
          id: q.id,
          domicilio: porTitular.get(q.holder_id) ?? null,
          nombre: q.label || 'Pase sin nombre',
          hasta: q.valid_until,
        })),
    }
  } catch {
    return { ok: false }
  }
}
