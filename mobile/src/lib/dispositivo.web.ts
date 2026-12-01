import { almacen } from './almacen'
import { uuid } from './uuid'

const CLAVE = 'weadmi.device_id'
let enMemoria: Promise<string> | null = null


/**
 * Versión web: UUID v4 generado una vez y guardado en `localStorage`. Si se borran los datos del
 * navegador, el servidor lo ve como un dispositivo nuevo (comportamiento conocido).
 */
export function obtenerDeviceId(): Promise<string> {
  if (!enMemoria) {
    enMemoria = (async () => {
      const guardado = await almacen.getItem(CLAVE)
      if (guardado) return guardado
      const nuevo = uuid()
      await almacen.setItem(CLAVE, nuevo)
      return nuevo
    })().catch((e) => {
      enMemoria = null
      throw e
    })
  }
  return enMemoria
}

/** Solo para pruebas. */
export function _reiniciarDeviceId() {
  enMemoria = null
}
