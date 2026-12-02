import { enteroParam, textoParam, type Params } from '@/lib/parametros-url'
import { TIPO_MOVIMIENTO } from '@/lib/constants'

export type FiltrosMovimientos = { query: string; anio: number | null; mes: number | null; tipo: number | null }

/** Filtros de la URL (`q`, `anio`, `mes`, `tipo`); los valores inválidos se ignoran. */
export function leerFiltrosMovimientos(sp: Params): FiltrosMovimientos {
  const tipo = enteroParam(sp.tipo, 1, 99)
  return {
    query: textoParam(sp.q),
    anio: enteroParam(sp.anio, 1900, 9999),
    mes: enteroParam(sp.mes, 1, 12),
    tipo: tipo === TIPO_MOVIMIENTO.INGRESO || tipo === TIPO_MOVIMIENTO.EGRESO ? tipo : null,
  }
}

/** Argumentos de `buscar_movimientos` / `resumen_movimientos`. */
export function argsMovimientos(f: FiltrosMovimientos) {
  return {
    p_q: f.query || undefined,
    p_anio: f.anio ?? undefined,
    p_mes: f.mes ?? undefined,
    p_tipo: f.tipo ?? undefined,
  }
}

/** Parámetros de URL equivalentes a los filtros (para la acción de exportar). */
export function filtrosAParams(f: FiltrosMovimientos): Record<string, string> {
  const p: Record<string, string> = {}
  if (f.query) p.q = f.query
  if (f.anio !== null) p.anio = String(f.anio)
  if (f.mes !== null) p.mes = String(f.mes)
  if (f.tipo !== null) p.tipo = String(f.tipo)
  return p
}
