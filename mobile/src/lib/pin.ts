import { useState } from 'react'
import { api, ApiError, MENSAJE_SIN_CONEXION } from './api'
import { debeCerrarSesion } from './auth'

export const MENSAJE_PIN_NO_DISPONIBLE = 'Tu PIN aún no está disponible. Contacta a la administración.'

/** El residente principal genera el PIN del domicilio (una sola vez). */
export const generarPin = (domicilioId: number) =>
  api<{ pin: string }>(`/api/app/domicilios/${domicilioId}/pin`, { method: 'POST' })

/** Estado del botón "Generar mi PIN": llama a la API y avisa con el PIN nuevo. */
export function useGenerarPin(
  domicilioId: number | null | undefined,
  alGenerar?: (pin: string) => void,
  alCambiarEstado?: () => void,
) {
  const [generando, setGenerando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pin, setPin] = useState<string | null>(null)
  const generar = async () => {
    if (domicilioId == null || generando) return
    setGenerando(true)
    setError(null)
    try {
      const r = await generarPin(domicilioId)
      setPin(r.pin)
      alGenerar?.(r.pin)
    } catch (e) {
      if (debeCerrarSesion(e)) return
      // 409: ya hay PIN (u otro lo está generando) ⇒ recargar el estado para mostrarlo.
      if (e instanceof ApiError && e.status === 409) alCambiarEstado?.()
      // 4xx y 502 (access-core) traen mensaje para el usuario; red y 500 ⇒ genérico.
      const conMensaje = e instanceof ApiError && e.status !== 0 && (e.status < 500 || e.status === 502)
      setError(conMensaje ? e.mensaje : MENSAJE_SIN_CONEXION)
    } finally {
      setGenerando(false)
    }
  }
  return { generar, generando, error, pin }
}
