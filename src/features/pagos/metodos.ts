/** Método que solo registra el pago en línea (Stripe); no se ofrece en el registro manual. */
export const METODO_EN_LINEA = 'Tarjeta (en línea)'

/** Métodos que se pueden elegir al registrar un pago a mano. */
export function metodosManuales<T extends { name: string }>(metodos: T[]): T[] {
  return metodos.filter((m) => m.name !== METODO_EN_LINEA)
}

export const MSG_METODO_EN_LINEA = 'Este método solo se usa en pagos en línea'

type ClienteMetodos = {
  from(tabla: 'metodos_pago'): {
    select(columnas: 'name'): {
      eq(col: 'id', id: number): { maybeSingle(): PromiseLike<{ data: { name: string } | null; error: { message: string } | null }> }
    }
  }
}

/** Servidor: true si `metodoPagoId` es el método reservado al pago en línea (no se registra a mano). */
export async function esMetodoEnLinea(supabase: unknown, metodoPagoId: number): Promise<boolean> {
  const { data, error } = await (supabase as ClienteMetodos)
    .from('metodos_pago')
    .select('name')
    .eq('id', metodoPagoId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data?.name === METODO_EN_LINEA
}
