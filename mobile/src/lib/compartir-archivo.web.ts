/** Descarga un `Blob` con el nombre dado (enlace temporal). */
export function descargar(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * Intenta `navigator.share` con el archivo; si el navegador no lo admite, lo descarga.
 * Devuelve `false` si la persona canceló el menú de compartir.
 */
export async function compartirBlob(blob: Blob, nombre: string, titulo: string): Promise<boolean> {
  const archivo = typeof File !== 'undefined' ? new File([blob], nombre, { type: blob.type }) : null
  if (archivo && typeof navigator !== 'undefined' && navigator.canShare?.({ files: [archivo] })) {
    try {
      await navigator.share({ files: [archivo], title: titulo })
      return true
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return false
    }
  }
  descargar(blob, nombre)
  return true
}

/** Versión web: comparte el PDF (si el navegador puede) o lo descarga. */
export async function compartirPdf(bytes: ArrayBuffer, nombre: string, titulo: string): Promise<void> {
  await compartirBlob(new Blob([bytes], { type: 'application/pdf' }), nombre, titulo)
}
