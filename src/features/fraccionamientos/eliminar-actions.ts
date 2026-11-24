'use server'

import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runSuperAdminAction } from '@/lib/auth/run-action'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { eliminarCuentaSiSinDomicilios } from '@/features/residentes/cuentas'
import {
  MSG_FRACCIONAMIENTO_ACTIVO,
  MSG_FRACCIONAMIENTO_NO_EXISTE,
  MSG_FRACCIONAMIENTO_REFERENCIADO,
} from './messages'

/** Cuentas de Auth que se borran a la vez (evita una espera larga en fraccionamientos grandes). */
const LOTE_CUENTAS = 10

export type ResumenEliminarFraccionamiento = {
  nombre: string
  activo: boolean
  domicilios: number
  residentes: number
  tarjetas: number
  controles: number
  cuotas: number
  pagos: number
  movimientos: number
  cuentas: number
}

/** Conteos para el diálogo de confirmación. Solo super admin. */
export async function resumenEliminarFraccionamiento(
  id: number,
): Promise<ActionResult<ResumenEliminarFraccionamiento>> {
  return runSuperAdminAction(async () => {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('resumen_eliminar_fraccionamiento', { p_fraccionamiento_id: id })
    if (error) {
      if (error.code === 'P0002') return fail(MSG_FRACCIONAMIENTO_NO_EXISTE)
      throw new Error(error.message)
    }
    return ok(data as ResumenEliminarFraccionamiento)
  })
}

/**
 * Borra el fraccionamiento y todos sus datos (función atómica en la base; exige que esté inactivo).
 * Después borra de Auth las cuentas que ya no pertenecen a ningún otro fraccionamiento. No toca access-core.
 */
export async function eliminarFraccionamiento(id: number): Promise<ActionResult<{ cuentasSinBorrar: number }>> {
  return runSuperAdminAction(async () => {
    const supabase = await createClient()
    const { data, error } = await supabase.rpc('eliminar_fraccionamiento', { p_fraccionamiento_id: id })
    if (error) {
      if (error.code === 'P0001') return fail(MSG_FRACCIONAMIENTO_ACTIVO)
      if (error.code === 'P0002') return fail(MSG_FRACCIONAMIENTO_NO_EXISTE)
      // Personal de este fraccionamiento con registros en otro (FK a perfiles): nada se borró.
      if (error.code === '23503') return fail(MSG_FRACCIONAMIENTO_REFERENCIADO)
      throw new Error(error.message)
    }
    const usuarios = (data ?? []) as string[]
    const fallidas: string[] = []
    if (usuarios.length > 0) {
      const admin = createAdminClient()
      for (let i = 0; i < usuarios.length; i += LOTE_CUENTAS) {
        const lote = usuarios.slice(i, i + LOTE_CUENTAS)
        const r = await Promise.allSettled(lote.map((u) => eliminarCuentaSiSinDomicilios(admin, u)))
        r.forEach((x, j) => x.status === 'rejected' && fallidas.push(lote[j]))
      }
      if (fallidas.length > 0) {
        console.error(`eliminarFraccionamiento ${id}: cuentas de Auth sin borrar: ${fallidas.join(', ')}`)
      }
    }
    revalidatePath('/admin', 'layout')
    return ok({ cuentasSinBorrar: fallidas.length })
  })
}
