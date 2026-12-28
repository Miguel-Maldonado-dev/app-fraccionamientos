/**
 * Versión web: comparte el texto con `navigator.share`. Cancelar no es error.
 * Sin `navigator.share` (p. ej. navegadores de escritorio) lanza, para que la pantalla sugiera copiar.
 */
export async function compartirTexto(texto: string): Promise<void> {
  if (typeof navigator.share !== 'function') throw new Error('Este navegador no permite compartir')
  try {
    await navigator.share({ text: texto })
  } catch (e) {
    if (!(e instanceof Error && e.name === 'AbortError')) throw e
  }
}
