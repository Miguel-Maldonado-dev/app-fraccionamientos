import * as Sharing from 'expo-sharing'
import type { RefObject } from 'react'
import { captureRef } from 'react-native-view-shot'

type Opciones = { titulo: string; nombre: string; obtenerEnlace: () => Promise<string> }

/** Captura la tarjeta del pase como PNG y abre la hoja de compartir nativa. */
export async function compartirPase(tarjeta: RefObject<unknown>, { titulo }: Opciones): Promise<void> {
  const uri = await captureRef(tarjeta as Parameters<typeof captureRef>[0], { format: 'png', quality: 1 })
  await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: titulo })
}
