/** Filtro de estado de las tareas abiertas (`?estadoTarea=`). */
export const ESTADOS_TAREA_ABIERTA = ['pendiente', 'error'] as const
export type EstadoTareaAbierta = (typeof ESTADOS_TAREA_ABIERTA)[number]

export function estadoTareaParam(v: string | string[] | undefined): EstadoTareaAbierta | null {
  const s = Array.isArray(v) ? v[0] : v
  return (ESTADOS_TAREA_ABIERTA as readonly string[]).includes(s ?? '') ? (s as EstadoTareaAbierta) : null
}
