import { MOTIVOS_APERTURA } from '@/features/aperturas/motivos'
import { TIME_ZONE } from '@/lib/constants'

const hora = new Intl.DateTimeFormat('es-MX', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', hour12: false })
const fechaHora = new Intl.DateTimeFormat('es-MX', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

export const formatoHora = (iso: string) => hora.format(new Date(iso))
export const formatoFechaHora = (iso: string) => fechaHora.format(new Date(iso))

export const etiquetaMotivo = (m: string | null) =>
  m ? (MOTIVOS_APERTURA[m as keyof typeof MOTIVOS_APERTURA] ?? m) : '—'

const RESULTADOS: Record<string, string> = {
  opened: 'Abierto',
  denied: 'Denegado',
  failed: 'Falló',
  timeout: 'Sin respuesta',
  moroso: 'Restringido',
  no_disponible: 'No disponible',
  limite: 'Límite de intentos',
  error: 'Error',
}
export const etiquetaResultado = (r: string) => RESULTADOS[r] ?? r
