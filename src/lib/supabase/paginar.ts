export const TAMANO_PAGINA = 50

export type Pagina<T> = { filas: T[]; total: number; pagina: number; paginas: number }

type Respuesta<T> = { data: T[] | null; count: number | null; error: { message: string } | null }

/** Normaliza el parámetro `?pagina=` (texto, número o ausente) a un entero >= 1. */
export function numeroDePagina(valor: string | string[] | number | null | undefined): number {
  const v = Array.isArray(valor) ? valor[0] : valor
  const n = typeof v === 'number' ? v : Number.parseInt(v ?? '', 10)
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1
}

/**
 * Lee una página. `consulta(desde, hasta)` debe armar la consulta con `select(..., { count: 'exact' })`,
 * un `.order()` estable y `.range(desde, hasta)`:
 *   paginar((a, b) => supabase.from('pagos_info').select('*', { count: 'exact' }).order('id').range(a, b), pagina)
 * Una página fuera de rango se ajusta a la última (se vuelve a consultar una vez).
 */
export async function paginar<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<Respuesta<T>>,
  pagina: number,
  tamano: number = TAMANO_PAGINA,
): Promise<Pagina<T>> {
  let actual = Math.max(1, Math.floor(pagina) || 1)
  const leer = async (p: number) => {
    const desde = (p - 1) * tamano
    const r = await consulta(desde, desde + tamano - 1)
    if (r.error) throw new Error(r.error.message)
    return { filas: r.data ?? [], total: r.count ?? 0 }
  }
  let { filas, total } = await leer(actual)
  const paginas = Math.max(1, Math.ceil(total / tamano))
  if (actual > paginas) {
    actual = paginas
    ;({ filas, total } = await leer(actual))
  }
  return { filas, total, pagina: actual, paginas }
}
