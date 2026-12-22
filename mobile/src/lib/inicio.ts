import { api } from './api'

export type BotonEstado = {
  id: number
  orden: number
  nombre: string
  icono: string
  ancho_completo: boolean
  habilitado: boolean
  /** 'azul' | 'azul_claro' | 'navy' | 'turquesa'; ausente en servidores viejos ⇒ azul_claro. */
  estilo?: string
}
export type EstadoDomicilio = {
  domicilio: { id: number; direccion: string }
  fraccionamiento: { nombre: string }
  moroso: boolean
  /** Acceso efectivo; ausente en servidores viejos ⇒ se deduce de `moroso`. */
  acceso?: 'activo' | 'inactivo'
  /** Por qué está inactivo: cuotas vencidas o ajuste de la administración (p. ej. sanción). */
  motivo?: 'adeudo' | 'administracion' | null
  pin: string | null
  /** false si el tipo de cuota no incluye PIN (se oculta la tarjeta); ausente en servidores viejos ⇒ se muestra. */
  mostrar_pin?: boolean
  /** El residente es principal, no hay PIN, el tipo de cuota lo incluye y el domicilio está sincronizado. */
  puede_generar_pin?: boolean
  /** false si el domicilio aún no tiene titular/instalación en access-core. */
  pin_disponible?: boolean
  botones: BotonEstado[]
}
export type StatusApertura = 'opened' | 'denied' | 'failed' | 'timeout'
/** `sin_presencia`: el sensor no detectó a nadie frente al acceso. */
export type MotivoApertura = 'sin_presencia'
export type ResidenteApp = { id: number; nombre: string; telefono: string; es_principal: boolean; con_acceso: boolean }

export const cargarEstado = (id: number) => api<EstadoDomicilio>(`/api/app/domicilios/${id}/estado`)
export const abrir = (domicilioId: number, botonId: number) =>
  api<{ status: StatusApertura; motivo?: MotivoApertura }>(`/api/app/domicilios/${domicilioId}/aperturas`, {
    method: 'POST',
    body: JSON.stringify({ botonId }),
  })

export const AVISO_ADEUDO = 'Tu domicilio tiene adeudos. Los accesos se reactivan al ponerte al corriente.'
export const AVISO_ADMINISTRACION =
  'Tu acceso fue desactivado por la administración. Para más información, contacta a la administración.'

/** Acceso y motivo del domicilio, compatible con servidores que solo envían `moroso`. */
export function accesoDe(e: Pick<EstadoDomicilio, 'moroso' | 'acceso' | 'motivo'>): {
  activo: boolean
  aviso: string | null
} {
  const activo = e.acceso ? e.acceso === 'activo' : !e.moroso
  if (activo) return { activo, aviso: null }
  return { activo, aviso: e.motivo === 'administracion' ? AVISO_ADMINISTRACION : AVISO_ADEUDO }
}
