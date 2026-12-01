import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'

/** Escribe el PDF en un archivo temporal y abre el menú de compartir del sistema. */
export async function compartirPdf(bytes: ArrayBuffer, nombre: string, titulo: string): Promise<void> {
  const archivo = new File(Paths.cache, nombre)
  await archivo.write(new Uint8Array(bytes))
  await Sharing.shareAsync(archivo.uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: titulo })
}
