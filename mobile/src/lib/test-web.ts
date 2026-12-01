/** Utilidades para probar las versiones `.web` con el entorno de Jest de la app (donde `window === globalThis`). */
export function memoriaStorage(): Storage {
  const datos = new Map<string, string>()
  return {
    get length() {
      return datos.size
    },
    clear: () => datos.clear(),
    getItem: (k) => datos.get(k) ?? null,
    key: (i) => [...datos.keys()][i] ?? null,
    removeItem: (k) => void datos.delete(k),
    setItem: (k, v) => void datos.set(k, String(v)),
  }
}

/** Define (o reemplaza) una propiedad global como lo haría el navegador; devuelve cómo restaurarla. */
export function definirGlobal(nombre: string, valor: unknown): () => void {
  const g = globalThis as Record<string, unknown>
  const previa = Object.getOwnPropertyDescriptor(g, nombre)
  Object.defineProperty(g, nombre, { configurable: true, writable: true, value: valor })
  return () => {
    if (previa) Object.defineProperty(g, nombre, previa)
    else delete g[nombre]
  }
}
