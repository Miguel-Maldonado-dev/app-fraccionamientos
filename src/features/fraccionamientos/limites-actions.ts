'use server'

import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runSuperAdminAction } from '@/lib/auth/run-action'
import { createClient } from '@/lib/supabase/server'
import { limitesDomicilioSchema, type LimitesDomicilio } from './limites'

/** Consola del super admin: topes de residentes, tarjetas y controles por domicilio. */
export async function guardarLimitesDomicilio(
  fraccionamientoId: number,
  input: LimitesDomicilio,
): Promise<ActionResult> {
  return runSuperAdminAction(async () => {
    const parsed = limitesDomicilioSchema.safeParse(input)
    if (!parsed.success) return fail(parsed.error.issues[0].message)
    const supabase = await createClient()
    const { data, error } = await supabase
      .from('fraccionamientos')
      .update({
        max_residentes: parsed.data.maxResidentes,
        max_tarjetas: parsed.data.maxTarjetas,
        max_controles: parsed.data.maxControles,
      })
      .eq('id', fraccionamientoId)
      .select('id')
    if (error) throw new Error(error.message)
    if (!data?.length) return fail('El fraccionamiento ya no existe. Recarga la página.')
    revalidatePath(`/admin/fraccionamientos/${fraccionamientoId}`, 'layout')
    return ok(undefined)
  })
}
