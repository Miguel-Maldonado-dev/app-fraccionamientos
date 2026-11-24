export const VISTAS_ACCESOS = ['registros', 'configuracion', 'sincronizacion'] as const
export type VistaAccesos = (typeof VISTAS_ACCESOS)[number]

export const ETIQUETA_VISTA: Record<VistaAccesos, string> = {
  registros: 'Registros',
  configuracion: 'Configuración',
  sincronizacion: 'Sincronización',
}

/** Vistas de la pantalla Accesos del administrador; la consola agrega Configuración. */
export const VISTAS_APP: readonly VistaAccesos[] = ['registros', 'sincronizacion']

/** Lee `?vista=` entre las `permitidas`; por omisión Registros. */
export function vistaAccesos(
  v: string | string[] | undefined,
  permitidas: readonly VistaAccesos[] = VISTAS_APP,
): VistaAccesos {
  const s = Array.isArray(v) ? v[0] : v
  return permitidas.find((x) => x === s) ?? 'registros'
}
