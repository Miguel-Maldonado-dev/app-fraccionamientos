const PAGINA = 1000

/**
 * Lee todas las filas paginando (PostgREST limita cada respuesta a 1,000).
 * La consulta debe llevar un `.order()` estable (termina en una columna única, p. ej. `id`) y
 * aplicar `.range(desde, hasta)`; si no, las páginas pueden repetir u omitir filas.
 */
export async function leerTodo<T>(
  consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const filas: T[] = []
  for (let desde = 0; ; desde += PAGINA) {
    const { data, error } = await consulta(desde, desde + PAGINA - 1)
    if (error) throw new Error(error.message)
    filas.push(...(data ?? []))
    if ((data ?? []).length < PAGINA) return filas
  }
}
