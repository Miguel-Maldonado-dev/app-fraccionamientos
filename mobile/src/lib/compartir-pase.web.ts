import type { RefObject } from 'react'
import { captureRef } from 'react-native-view-shot'
import { compartirBlob, descargar } from './compartir-archivo.web'

type Opciones = { titulo: string; nombre: string; obtenerEnlace: () => Promise<string> }

async function imagen(tarjeta: RefObject<unknown>): Promise<Blob | null> {
  try {
    const uri = await captureRef(tarjeta as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'data-uri' })
    return await (await fetch(uri)).blob()
  } catch {
    return null
  }
}

/**
 * Versión web: genera la imagen de la tarjeta en el navegador y la comparte con `navigator.share`
 * si admite archivos. Si no, comparte el enlace público del pase; sin `navigator.share`, descarga la imagen.
 */
export async function compartirPase(tarjeta: RefObject<unknown>, { titulo, nombre, obtenerEnlace }: Opciones): Promise<void> {
  const png = await imagen(tarjeta)
  const archivo = png ? new File([png], nombre, { type: 'image/png' }) : null
  if (archivo && navigator.canShare?.({ files: [archivo] })) {
    await compartirBlob(png!, nombre, titulo)
    return
  }
  if (typeof navigator.share === 'function') {
    const url = await obtenerEnlace()
    try {
      await navigator.share({ title: titulo, text: titulo, url })
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) throw e
    }
    return
  }
  if (!png) throw new Error('No se pudo generar la imagen del pase')
  descargar(png, nombre)
}
