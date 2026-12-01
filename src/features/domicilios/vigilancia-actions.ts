'use server'

import { fail, ok, type ActionResult } from '@/lib/action-result'
import { MSG_NO_PERMISO, runAction } from '@/lib/auth/run-action'
import { ROLES } from '@/lib/constants'
import { createAdminClient } from '@/lib/supabase/admin'
import { MSG_DOMICILIO_NO_ENCONTRADO, MSG_LIMITE_TELEFONOS, MSG_SIN_TELEFONO } from './messages'
import { LIMITE_TELEFONOS_POR_HORA } from './vigilancia'

/**
 * "Ver teléfono" de vigilancia: solo su fraccionamiento, 30 consultas por hora por guardia,
 * y cada consulta queda en `consultas_telefono_vigilancia` (escritura con service-role).
 */
export async function verTelefonoVigilancia(domicilioId: number): Promise<ActionResult<{ telefono: string }>> {
  return runAction([ROLES.VIGILANCIA], async (user) => {
    const fid = user.fraccionamientoId
    if (fid == null) return fail(MSG_NO_PERMISO)
    if (!Number.isSafeInteger(domicilioId) || domicilioId <= 0) return fail(MSG_DOMICILIO_NO_ENCONTRADO)

    const admin = createAdminClient()
    const { data: domicilio, error: eDom } = await admin
      .from('domicilios')
      .select('id')
      .eq('id', domicilioId)
      .eq('fraccionamiento_id', fid)
      .maybeSingle()
    if (eDom) throw new Error(eDom.message)
    if (!domicilio) return fail(MSG_DOMICILIO_NO_ENCONTRADO)

    const haceUnaHora = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    const { count, error: eCount } = await admin
      .from('consultas_telefono_vigilancia')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', haceUnaHora)
    if (eCount) throw new Error(eCount.message)
    if ((count ?? 0) >= LIMITE_TELEFONOS_POR_HORA) return fail(MSG_LIMITE_TELEFONOS)

    const { data: residente, error: eRes } = await admin
      .from('residentes')
      .select('id, telefono')
      .eq('domicilio_id', domicilioId)
      .eq('fraccionamiento_id', fid)
      .eq('es_principal', true)
      .order('id')
      .limit(1)
      .maybeSingle()
    if (eRes) throw new Error(eRes.message)
    const telefono = residente?.telefono?.trim()
    if (!residente || !telefono) return fail(MSG_SIN_TELEFONO)

    const { error: eIns } = await admin.from('consultas_telefono_vigilancia').insert({
      fraccionamiento_id: fid,
      user_id: user.id,
      domicilio_id: domicilioId,
      residente_id: residente.id,
    })
    if (eIns) throw new Error(eIns.message)
    return ok({ telefono })
  })
}
