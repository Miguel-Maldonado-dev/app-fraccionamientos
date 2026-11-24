import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/types'
import type { ReciboExtraPlataforma, ReciboPlataforma } from './recibo'

type Cliente = SupabaseClient<Database>

export type ResumenCobranza = {
  id: number
  nombre: string
  activo: boolean
  mensualidad: number
  pendientes: number
  vencidas: number
  importePendiente: number
  importeVencido: number
  ultimoPago: string | null
  /** Día del mes en que vencen sus cuotas (1..28). */
  diaVencimiento: number
}

export type CuotaPlataforma = {
  id: number
  anio: number
  mes: number
  importe: number
  fechaVencimiento: string
  estatus: string
  canceladaMotivo: string | null
  pago: { id: number; fechaPago: string; metodo: string; referencia: string | null; folio: string } | null
}

/** Resumen de cobranza por fraccionamiento (todos o uno). Pasa por `cobranza_resumen`: solo super admin y cobranza. */
export async function listResumenCobranza(supabase: Cliente, fraccionamientoId?: number): Promise<ResumenCobranza[]> {
  const { data, error } = await supabase.rpc('cobranza_resumen', fraccionamientoId ? { p_id: fraccionamientoId } : {})
  if (error) throw new Error(`No se pudo leer la cobranza: ${error.message}`)
  return (data ?? []).map((r) => ({
    id: r.id,
    nombre: r.nombre,
    activo: r.activo,
    mensualidad: Number(r.mensualidad),
    pendientes: r.pendientes,
    vencidas: r.vencidas,
    importePendiente: Number(r.importe_pendiente),
    importeVencido: Number(r.importe_vencido),
    ultimoPago: r.ultimo_pago,
    diaVencimiento: r.dia_vencimiento,
  }))
}

export async function listCuotasPlataforma(supabase: Cliente, fraccionamientoId: number): Promise<CuotaPlataforma[]> {
  const { data, error } = await supabase
    .from('cuotas_plataforma')
    .select(
      'id, anio, mes, importe, fecha_vencimiento, estatus, cancelada_motivo, pagos_plataforma(id, fecha_pago, referencia, folio, metodos_pago(name))',
    )
    .eq('fraccionamiento_id', fraccionamientoId)
    .order('anio', { ascending: false })
    .order('mes', { ascending: false })
  if (error) throw new Error(`No se pudieron leer las cuotas: ${error.message}`)
  return (data ?? []).map((c) => {
    const p = c.pagos_plataforma
    return {
      id: c.id,
      anio: c.anio,
      mes: c.mes,
      importe: Number(c.importe),
      fechaVencimiento: c.fecha_vencimiento,
      estatus: c.estatus,
      canceladaMotivo: c.cancelada_motivo,
      pago: p
        ? { id: p.id, fechaPago: p.fecha_pago, metodo: p.metodos_pago?.name ?? '', referencia: p.referencia, folio: p.folio }
        : null,
    }
  })
}

/** Suma de los pagos con fecha dentro del mes (YYYY-MM). */
function rangoMes(anio: number, mes: number) {
  const desde = `${anio}-${String(mes).padStart(2, '0')}-01`
  const hasta = mes === 12 ? `${anio + 1}-01-01` : `${anio}-${String(mes + 1).padStart(2, '0')}-01`
  return { desde, hasta }
}

/** Total de pagos extra (implementación, instalaciones…) con fecha de pago en el mes. */
export async function extrasDelMes(supabase: Cliente, anio: number, mes: number): Promise<number> {
  const { desde, hasta } = rangoMes(anio, mes)
  const { data, error } = await supabase
    .from('pagos_extra_plataforma')
    .select('importe')
    .gte('fecha_pago', desde)
    .lt('fecha_pago', hasta)
  if (error) throw new Error(`No se pudieron leer los pagos extra: ${error.message}`)
  return (data ?? []).reduce((s, p) => s + Number(p.importe), 0)
}

export async function cobradoDelMes(supabase: Cliente, anio: number, mes: number): Promise<number> {
  const { desde, hasta } = rangoMes(anio, mes)
  const { data, error } = await supabase
    .from('pagos_plataforma')
    .select('importe')
    .gte('fecha_pago', desde)
    .lt('fecha_pago', hasta)
  if (error) throw new Error(`No se pudieron leer los pagos: ${error.message}`)
  return (data ?? []).reduce((s, p) => s + Number(p.importe), 0)
}

/** Datos del recibo de un pago de la plataforma; null si no existe o RLS lo oculta. */
export async function getReciboPlataforma(supabase: Cliente, pagoId: number): Promise<ReciboPlataforma | null> {
  const { data, error } = await supabase
    .from('pagos_plataforma')
    .select('fecha_pago, referencia, folio, importe, metodos_pago(name), cuotas_plataforma(anio, mes, fecha_vencimiento, fraccionamiento_id)')
    .eq('id', pagoId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el pago: ${error.message}`)
  if (!data || !data.cuotas_plataforma) return null
  const c = data.cuotas_plataforma
  // Cobranza no lee `fraccionamientos`: el nombre sale del resumen.
  const [f] = await listResumenCobranza(supabase, c.fraccionamiento_id)
  return {
    fraccionamiento: f?.nombre ?? '',
    anio: c.anio,
    mes: c.mes,
    fechaVencimiento: c.fecha_vencimiento,
    fechaPago: data.fecha_pago,
    metodo: data.metodos_pago?.name ?? '',
    referencia: data.referencia,
    folio: data.folio,
    importe: Number(data.importe),
  }
}

export type PagoExtraPlataforma = {
  id: number
  concepto: string
  importe: number
  fechaPago: string
  metodo: string
  referencia: string | null
}

export async function listPagosExtraPlataforma(supabase: Cliente, fraccionamientoId: number): Promise<PagoExtraPlataforma[]> {
  const { data, error } = await supabase
    .from('pagos_extra_plataforma')
    .select('id, concepto, importe, fecha_pago, referencia, metodos_pago(name)')
    .eq('fraccionamiento_id', fraccionamientoId)
    .order('fecha_pago', { ascending: false })
    .order('id', { ascending: false })
  if (error) throw new Error(`No se pudieron leer los pagos extra: ${error.message}`)
  return (data ?? []).map((p) => ({
    id: p.id,
    concepto: p.concepto,
    importe: Number(p.importe),
    fechaPago: p.fecha_pago,
    metodo: p.metodos_pago?.name ?? '',
    referencia: p.referencia,
  }))
}

/** Datos del recibo de un pago extra; null si no existe o RLS lo oculta. */
export async function getReciboExtraPlataforma(supabase: Cliente, pagoId: number): Promise<ReciboExtraPlataforma | null> {
  const { data, error } = await supabase
    .from('pagos_extra_plataforma')
    .select('fraccionamiento_id, concepto, importe, fecha_pago, referencia, folio, metodos_pago(name)')
    .eq('id', pagoId)
    .maybeSingle()
  if (error) throw new Error(`No se pudo leer el pago extra: ${error.message}`)
  if (!data) return null
  const [f] = await listResumenCobranza(supabase, data.fraccionamiento_id)
  return {
    fraccionamiento: f?.nombre ?? '',
    concepto: data.concepto,
    fechaPago: data.fecha_pago,
    metodo: data.metodos_pago?.name ?? '',
    referencia: data.referencia,
    folio: data.folio,
    importe: Number(data.importe),
  }
}
