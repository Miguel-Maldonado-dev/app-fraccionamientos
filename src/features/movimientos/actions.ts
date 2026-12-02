'use server'

import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { esMetodoEnLinea, MSG_METODO_EN_LINEA } from '@/features/pagos/metodos'
import { runAction } from '@/lib/auth/run-action'
import { ROLES_CONSULTA, ROLES_GESTION } from '@/lib/constants'
import { createClient } from '@/lib/supabase/server'
import type { Views } from '@/lib/supabase/types'
import { leerFiltrosMovimientos } from './filtros'
import { listMovimientosFiltrados } from './queries'
import { movimientoSchema, type MovimientoInput } from './schemas'

/** Registra un movimiento manual. Los ingresos por pagos los crea el trigger `trg_pagos_to_movimientos`. */
export async function registrarMovimiento(input: MovimientoInput): Promise<ActionResult> {
  const parsed = movimientoSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)
  const { tipoId, descripcion, importe, metodoPagoId, fechaMovimiento } = parsed.data

  return runAction(ROLES_GESTION, async (user) => {
    const supabase = await createClient()
    if (await esMetodoEnLinea(supabase, metodoPagoId)) return fail(MSG_METODO_EN_LINEA)
    const { error } = await supabase.from('movimientos_financieros').insert({
      tipo_id: tipoId,
      descripcion,
      importe,
      metodo_pago_id: metodoPagoId,
      user_id: user.id,
      fecha_movimiento: fechaMovimiento,
    })
    if (error) throw new Error(error.message)

    revalidatePath('/movimientos')
    revalidatePath('/')
    return ok(undefined)
  })
}

/**
 * Todos los movimientos que cumplen los filtros de la pantalla (parámetros de la URL), para exportar.
 * Se leen en el servidor en páginas de 1,000; la RLS limita al fraccionamiento del usuario.
 */
export async function exportarMovimientos(
  params: Record<string, string>,
): Promise<ActionResult<Views<'movimientos_info'>[]>> {
  const filtros = leerFiltrosMovimientos(params ?? {})
  return runAction(ROLES_CONSULTA, async () => {
    const supabase = await createClient()
    return ok(await listMovimientosFiltrados(supabase, filtros))
  })
}
