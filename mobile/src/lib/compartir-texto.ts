import { Share } from 'react-native'

/** Abre la hoja de compartir nativa con un texto (WhatsApp, Mensajes, correo…). */
export async function compartirTexto(texto: string): Promise<void> {
  await Share.share({ message: texto })
}
