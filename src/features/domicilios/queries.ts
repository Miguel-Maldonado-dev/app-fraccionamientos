import type { SupabaseClient } from '@supabase/supabase-js'
import { TIPO_PAGO, type MedioAcceso } from '@/lib/constants'
import type { Database } from '@/lib/supabase/database.types'
import { leerTodo } from '@/lib/supabase/leer-todo'
import { paginar, type Pagina } from '@/lib/supabase/paginar'
import type { Tables, Views } from '@/lib/supabase/types'
import { accesoAplicado } from './acceso-aplicado'
import type { VistaDomicilios } from './components/domicilios-filters'
import { mediosDeDomicilio } from './medios-domicilio'

export type DomicilioInfo = Views<'domicilios_info'>

/**
 * Filtros de la vista de gestión; `tipoCuota = '__sin_tipo__'` = sin tipo (sin cuentas de servicio),
 * `acceso = 'manual'` = ajuste manual; `vista = 'servicio'` lista solo cuentas de servicio (sin estatus ni tipo).
 */
export type FiltrosDomicilios = {
  q: string
  estatus: string | null
  tipoCuota: string | null
  acceso: string | null
  vista: VistaDomicilios
}

const argsDomicilios = (f: FiltrosDomicilios) => ({
  p_q: f.q || undefined,
  // Estatus y tipo de cuota no aplican a las cuentas de servicio.
  p_estatus: f.vista === 'servicio' ? undefined : (f.estatus ?? undefined),
  p_tipo_cuota: f.vista === 'servicio' ? undefined : (f.tipoCuota ?? undefined),
  p_acceso: f.acceso ?? undefined,
})

/** Una página de domicilios (`buscar_domicilios`), con búsqueda y filtros en el servidor. */
export async function listDomiciliosPagina(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosDomicilios,
  pagina: number,
): Promise<Pagina<DomicilioInfo>> {
  try {
    return await paginar((a, b) => {
      let q = supabase.rpc('buscar_domicilios', argsDomicilios(filtros), { count: 'exact' })
      // `buscar_domicilios` no distingue cuentas de servicio: cada vista filtra su resultado.
      q = q.eq('es_servicio', filtros.vista === 'servicio')
      // `orden`: row_number por dirección natural (collation natural_es) e id, calculado en la RPC.
      return q.order('orden', { ascending: true }).range(a, b)
    }, pagina)
  } catch (e) {
    throw new Error(`No se pudieron leer los domicilios: ${(e as Error).message}`)
  }
}

/** Cuántos domicilios y cuántas cuentas de servicio tiene el fraccionamiento (para el selector de vista). */
export async function contarDomiciliosPorVista(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number,
): Promise<Record<VistaDomicilios, number>> {
  // El super admin ve todos los fraccionamientos por RLS: se acota al del contexto.
  const contar = (servicio: boolean) =>
    supabase
      .from('domicilios')
      .select('id', { count: 'exact', head: true })
      .eq('fraccionamiento_id', fraccionamientoId)
      .eq('es_servicio', servicio)
  const [domicilios, servicio] = await Promise.all([contar(false), contar(true)])
  const error = domicilios.error ?? servicio.error
  if (error) throw new Error(`No se pudieron contar los domicilios: ${error.message}`)
  return { domicilios: domicilios.count ?? 0, servicio: servicio.count ?? 0 }
}

export type ResumenDomicilios = { total: number; alCorriente: number; morosos: number }

/** Conteos de todas las páginas con los mismos filtros (`resumen_domicilios` excluye las cuentas de servicio). */
export async function resumenDomicilios(
  supabase: SupabaseClient<Database>,
  filtros: FiltrosDomicilios,
): Promise<ResumenDomicilios> {
  // Cuentas de servicio: no son unidades, no hay nada que contar.
  if (filtros.vista === 'servicio') return { total: 0, alCorriente: 0, morosos: 0 }
  const { data, error } = await supabase.rpc('resumen_domicilios', argsDomicilios(filtros))
  if (error) throw new Error(`No se pudo leer el resumen de domicilios: ${error.message}`)
  const r = data?.[0]
  return { total: Number(r?.total ?? 0), alCorriente: Number(r?.al_corriente ?? 0), morosos: Number(r?.morosos ?? 0) }
}

export async function getDomicilioInfo(
  supabase: SupabaseClient<Database>,
  id: number,
): Promise<DomicilioInfo | null> {
  const { data, error } = await supabase.from('domicilios_info').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(`No se pudo leer el domicilio: ${error.message}`)
  return data
}

export async function listConceptosRecurrentes(
  supabase: SupabaseClient<Database>,
): Promise<Tables<'conceptos_pago'>[]> {
  const query = supabase.from('conceptos_pago').select('*').eq('tipo_pago_id', TIPO_PAGO.RECURRENTE)
  const { data, error } = await query.order('nombre', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los conceptos: ${error.message}`)
  return data ?? []
}

export async function listDomiciliosOptions(
  supabase: SupabaseClient<Database>,
): Promise<{ id: number; direccion: string }[]> {
  try {
    return await leerTodo((a, b) =>
      supabase.from('domicilios').select('id, direccion').order('direccion', { ascending: true }).order('id').range(a, b),
    )
  } catch (e) {
    throw new Error(`No se pudieron leer los domicilios: ${(e as Error).message}`)
  }
}

export async function getDomicilioConcepto(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<Tables<'domicilio_concepto'> | null> {
  const { data, error } = await supabase
    .from('domicilio_concepto')
    .select('*')
    .eq('domicilio_id', domicilioId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el concepto del domicilio: ${error.message}`)
  return data
}

/*
 * Lecturas de la consola del super admin. No usan `domicilios_info`, cuyo `estatus` depende de
 * `cuotas` (el super admin no tiene acceso a dinero): arman la misma forma sin estatus.
 */

/** Tipos de cuota recurrentes de un fraccionamiento para el selector de la consola: sin importes. */
export async function listTiposCuotaConsola(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number,
): Promise<{ id: number; nombre: string }[]> {
  const { data, error } = await supabase
    .from('conceptos_pago')
    .select('id, nombre')
    .eq('fraccionamiento_id', fraccionamientoId)
    .eq('tipo_pago_id', TIPO_PAGO.RECURRENTE)
    .order('nombre', { ascending: true })
  if (error) throw new Error(`No se pudieron leer los conceptos: ${error.message}`)
  return data ?? []
}

/** Domicilios de un fraccionamiento, con el residente principal y sin estatus de pago. */
export async function listDomiciliosConsola(
  supabase: SupabaseClient<Database>,
  fraccionamientoId: number,
): Promise<DomicilioInfo[]> {
  const [doms, resis, dcs, tipos, perfilesTipo] = await Promise.all([
    leerTodo((a, b) =>
      supabase
        .from('domicilios')
        .select(
          'id, direccion, fecha_alta, observaciones, perfil_asignado_id, acceso_forzado, es_servicio, perfil_servicio_id, perfil_servicio_nombre',
        )
        .eq('fraccionamiento_id', fraccionamientoId)
        .order('direccion', { ascending: true })
        .order('id')
        .range(a, b),
    ),
    leerTodo((a, b) =>
      supabase
        .from('residentes')
        .select('id, domicilio_id, nombre')
        .eq('fraccionamiento_id', fraccionamientoId)
        .eq('es_principal', true)
        .order('id')
        .range(a, b),
    ),
    leerTodo((a, b) =>
      supabase
        .from('domicilio_concepto')
        .select('domicilio_id, concepto_id')
        .eq('fraccionamiento_id', fraccionamientoId)
        .order('domicilio_id')
        .range(a, b),
    ),
    supabase.from('conceptos_pago').select('id, nombre').eq('fraccionamiento_id', fraccionamientoId),
    supabase
      .from('concepto_pago_acceso')
      .select('concepto_pago_id, perfil_corriente_id, perfil_moroso_id')
      .eq('fraccionamiento_id', fraccionamientoId),
  ])
  if (tipos.error) throw new Error(`No se pudieron leer los conceptos: ${tipos.error.message}`)
  if (perfilesTipo.error) throw new Error(`No se pudieron leer los perfiles: ${perfilesTipo.error.message}`)
  const perfilesDe = new Map(
    (perfilesTipo.data ?? []).map((p) => [
      p.concepto_pago_id,
      { corriente: p.perfil_corriente_id, moroso: p.perfil_moroso_id },
    ]),
  )
  const nombreConcepto = new Map((tipos.data ?? []).map((t) => [t.id, t.nombre]))
  const conceptoDe = new Map(dcs.map((x) => [x.domicilio_id, x.concepto_id]))
  const principal = new Map<number, string>()
  for (const r of resis) if (!principal.has(r.domicilio_id)) principal.set(r.domicilio_id, r.nombre)
  return doms.map((d) => ({
    id: d.id,
    direccion: d.direccion,
    fecha_alta: d.fecha_alta,
    observaciones: d.observaciones,
    residente_principal: principal.get(d.id) ?? 'Sin información',
    id_concepto: conceptoDe.get(d.id) ?? null,
    tipo_cuota: nombreConcepto.get(conceptoDe.get(d.id) ?? -1) ?? null,
    medios: null,
    estatus: null,
    acceso: d.es_servicio
      ? // Misma regla que `domicilios_info.acceso` para cuentas de servicio.
        d.acceso_forzado === 'inactivo'
        ? 'Inactivo'
        : accesoAplicado(d.perfil_asignado_id, { corriente: d.perfil_servicio_id, moroso: null })
      : accesoAplicado(d.perfil_asignado_id, perfilesDe.get(conceptoDe.get(d.id) ?? -1)),
    acceso_manual: d.acceso_forzado !== null,
    es_servicio: d.es_servicio,
    perfil_servicio_nombre: d.perfil_servicio_nombre,
  }))
}

export type DomicilioConsola = DomicilioInfo & { fraccionamientoId: number }

/** Un domicilio con su tipo de cuota y accesos; trae su `fraccionamientoId` para que la página lo compare con la URL. */
export async function getDomicilioConsola(
  supabase: SupabaseClient<Database>,
  id: number,
): Promise<DomicilioConsola | null> {
  const { data: d, error } = await supabase
    .from('domicilios')
    .select('id, direccion, fecha_alta, observaciones, fraccionamiento_id, es_servicio, perfil_servicio_nombre')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el domicilio: ${error.message}`)
  if (!d) return null
  const fid = d.fraccionamiento_id

  const [principal, dc] = await Promise.all([
    supabase
      .from('residentes')
      .select('nombre')
      .eq('fraccionamiento_id', fid)
      .eq('domicilio_id', id)
      .eq('es_principal', true)
      .limit(1)
      .maybeSingle(),
    supabase
      .from('domicilio_concepto')
      .select('concepto_id')
      .eq('fraccionamiento_id', fid)
      .eq('domicilio_id', id)
      .maybeSingle(),
  ])
  if (principal.error) throw new Error(`No se pudo leer el residente principal: ${principal.error.message}`)
  if (dc.error) throw new Error(`No se pudo leer el concepto del domicilio: ${dc.error.message}`)

  const conceptoId = dc.data?.concepto_id ?? null
  let tipoCuota: string | null = null
  // Igual que `domicilios_info`: los medios salen de `medios_domicilio` (tipo de cuota o cuenta de servicio).
  const medios: MedioAcceso[] = await mediosDeDomicilio(supabase, id)
  if (conceptoId !== null) {
    const cp = await supabase.from('conceptos_pago').select('nombre').eq('fraccionamiento_id', fid).eq('id', conceptoId).maybeSingle()
    if (cp.error) throw new Error(`No se pudo leer el tipo de cuota: ${cp.error.message}`)
    tipoCuota = cp.data?.nombre ?? null
  }

  return {
    id: d.id,
    direccion: d.direccion,
    fecha_alta: d.fecha_alta,
    observaciones: d.observaciones,
    residente_principal: principal.data?.nombre ?? 'Sin información',
    id_concepto: conceptoId,
    tipo_cuota: tipoCuota,
    medios,
    estatus: null,
    // El detalle muestra el permiso con su propia consulta; la tabla no usa este registro.
    acceso: null,
    acceso_manual: false,
    es_servicio: d.es_servicio,
    perfil_servicio_nombre: d.perfil_servicio_nombre,
    fraccionamientoId: fid,
  }
}

/** Permiso de acceso del domicilio en access-core: el nombre del perfil asignado y si difiere del deseado. */
export type PermisoDomicilio = { nombre: string | null; pendiente: boolean }

/**
 * `null` si el fraccionamiento no tiene instalación de access-core. El nombre sale de los perfiles del
 * tipo de cuota (`perfil_corriente_*` / `perfil_moroso_*`) que coinciden con `perfil_asignado_id`; en una
 * cuenta de servicio, de su `perfil_servicio_*`.
 * Solo para el fraccionamiento: el nombre del permiso (y `perfil_deseado`) revela el estado de pago,
 * así que la consola del super admin nunca lo muestra.
 */
export async function getPermisoDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<PermisoDomicilio | null> {
  const { data: dom, error } = await supabase
    .from('domicilios')
    .select('perfil_asignado_id, fraccionamiento_id, es_servicio, perfil_servicio_id, perfil_servicio_nombre')
    .eq('id', domicilioId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el domicilio: ${error.message}`)
  if (!dom) return null

  const [fracc, dc] = await Promise.all([
    supabase.from('fraccionamientos').select('instalacion_id').eq('id', dom.fraccionamiento_id).maybeSingle(),
    dom.es_servicio
      ? Promise.resolve({ data: null, error: null })
      : supabase.from('domicilio_concepto').select('concepto_id').eq('domicilio_id', domicilioId).maybeSingle(),
  ])
  if (fracc.error) throw new Error(`No se pudo leer el fraccionamiento: ${fracc.error.message}`)
  if (!fracc.data?.instalacion_id) return null
  if (dc.error) throw new Error(`No se pudo leer el concepto del domicilio: ${dc.error.message}`)

  const asignado = dom.perfil_asignado_id
  let nombre: string | null = null
  if (dom.es_servicio) {
    if (asignado && asignado === dom.perfil_servicio_id) nombre = dom.perfil_servicio_nombre
  } else if (dc.data && asignado) {
    const { data: acc, error: errAcc } = await supabase
      .from('concepto_pago_acceso')
      .select('perfil_corriente_id, perfil_corriente_nombre, perfil_moroso_id, perfil_moroso_nombre')
      .eq('concepto_pago_id', dc.data.concepto_id)
      .maybeSingle()
    if (errAcc) throw new Error(`No se pudo leer el acceso del concepto: ${errAcc.message}`)
    if (acc?.perfil_corriente_id === asignado) nombre = acc.perfil_corriente_nombre
    else if (acc?.perfil_moroso_id === asignado) nombre = acc.perfil_moroso_nombre
  }

  const { data: deseado, error: errDeseado } = await supabase.rpc('perfil_deseado', { p_domicilio_id: domicilioId })
  if (errDeseado) throw new Error(`No se pudo calcular el permiso del domicilio: ${errDeseado.message}`)
  return { nombre, pendiente: (deseado ?? null) !== (asignado ?? null) }
}

/** Instalación de access-core del fraccionamiento del domicilio (`null` si no tiene o no se ve el domicilio). */
export async function getInstalacionDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<string | null> {
  const { data: dom, error } = await supabase
    .from('domicilios')
    .select('fraccionamiento_id')
    .eq('id', domicilioId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el domicilio: ${error.message}`)
  if (!dom) return null
  const { data, error: errFracc } = await supabase
    .from('fraccionamientos')
    .select('instalacion_id')
    .eq('id', dom.fraccionamiento_id)
    .maybeSingle()
  if (errFracc) throw new Error(`No se pudo leer el fraccionamiento: ${errFracc.message}`)
  return data?.instalacion_id ?? null
}

export type EstadoAccesoDomicilio = {
  es_moroso: boolean
  acceso_forzado: string | null
  forzado_por_nombre: string | null
  forzado_en: string | null
}

/** Morosidad y ajuste manual del domicilio (RPC solo para administrador y tesorero). */
export async function getEstadoAccesoDomicilio(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<EstadoAccesoDomicilio | null> {
  const { data, error } = await supabase.rpc('estado_acceso_domicilio', { p_domicilio_id: domicilioId })
  if (error) throw new Error(`No se pudo leer el estado de acceso: ${error.message}`)
  return data?.[0] ?? null
}

export type ResumenEliminar = Database['public']['Functions']['resumen_eliminar_domicilio']['Returns'][number]

/** Lo que se borraría con el domicilio; `null` si el usuario no puede eliminarlo. */
export async function getResumenEliminar(
  supabase: SupabaseClient<Database>,
  domicilioId: number,
): Promise<ResumenEliminar | null> {
  const { data, error } = await supabase.rpc('resumen_eliminar_domicilio', { p_domicilio_id: domicilioId })
  if (error) throw new Error(`No se pudo leer el resumen del domicilio: ${error.message}`)
  return data?.[0] ?? null
}
