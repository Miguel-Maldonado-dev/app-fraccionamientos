export type EstatusCuotaPlataforma = 'pendiente' | 'pagado' | 'cancelada'
export type EstatusVisible = 'Pendiente' | 'Vencido' | 'Pagado' | 'Cancelada'

/** "Vencido" no se guarda: es una cuota pendiente cuyo vencimiento (YYYY-MM-DD) ya pasó. */
export function estatusVisible(estatus: string, fechaVencimiento: string, hoy: string): EstatusVisible {
  if (estatus === 'pagado') return 'Pagado'
  if (estatus === 'cancelada') return 'Cancelada'
  return fechaVencimiento < hoy ? 'Vencido' : 'Pendiente'
}
