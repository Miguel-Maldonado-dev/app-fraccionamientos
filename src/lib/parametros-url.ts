export type Params = Record<string, string | string[] | undefined>

/** Entero del parámetro, o `null` si falta o no es válido. */
export function enteroParam(v: string | string[] | null | undefined, min: number, max: number): number | null {
  const s = Array.isArray(v) ? v[0] : v
  if (s == null || !/^\d+$/.test(s)) return null
  const n = Number(s)
  return n >= min && n <= max ? n : null
}

/** Texto del parámetro (primer valor), recortado; `''` si falta. */
export function textoParam(v: string | string[] | null | undefined): string {
  const s = Array.isArray(v) ? v[0] : v
  return (s ?? '').trim().slice(0, 200)
}
