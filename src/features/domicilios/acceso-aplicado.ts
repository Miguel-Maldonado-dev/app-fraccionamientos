/** Estado del acceso aplicado en access-core (misma regla que la vista `domicilios_info.acceso`). */
export type AccesoAplicado = 'Activo' | 'Inactivo' | 'Sin sincronizar'

export function accesoAplicado(
  asignado: string | null,
  perfiles: { corriente: string | null; moroso: string | null } | undefined,
): AccesoAplicado {
  if (asignado && perfiles) {
    if (asignado === perfiles.corriente) return 'Activo'
    if (asignado === perfiles.moroso) return 'Inactivo'
  }
  return 'Sin sincronizar'
}
