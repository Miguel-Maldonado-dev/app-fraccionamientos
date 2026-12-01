/**
 * Versión web de `almacen.ts`: `localStorage` con la misma interfaz asíncrona. En el navegador no
 * hay límite de ~2 KB por valor, así que `almacenFragmentado` guarda el valor completo en una sola clave.
 * Sin `window` (export estático) o con el almacenamiento bloqueado, lee `null` y no guarda nada.
 */
function local(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

export const almacen = {
  getItem: async (clave: string): Promise<string | null> => local()?.getItem(clave) ?? null,
  setItem: async (clave: string, valor: string): Promise<void> => local()?.setItem(clave, valor),
  removeItem: async (clave: string): Promise<void> => local()?.removeItem(clave),
}

export const almacenFragmentado = almacen
