import { enteroParam, textoParam, type Params } from '@/lib/parametros-url'

export type FiltrosPagos = { query: string; anio: number | null; mes: number | null; concepto: string | null }

/** Filtros de la URL (`q`, `anio`, `mes`, `concepto`); los valores inválidos se ignoran. */
export function leerFiltrosPagos(sp: Params): FiltrosPagos {
  return {
    query: textoParam(sp.q),
    anio: enteroParam(sp.anio, 1900, 9999),
    mes: enteroParam(sp.mes, 1, 12),
    concepto: textoParam(sp.concepto) || null,
  }
}

/** Argumentos de `buscar_pagos` / `resumen_pagos`. */
export function argsPagos(f: FiltrosPagos) {
  return {
    p_q: f.query || undefined,
    p_anio: f.anio ?? undefined,
    p_mes: f.mes ?? undefined,
    p_concepto: f.concepto ?? undefined,
  }
}
