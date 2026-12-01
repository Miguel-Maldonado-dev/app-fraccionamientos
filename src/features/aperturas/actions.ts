'use server'

import { fail, ok, type ActionResult } from '@/lib/action-result'
import { AccessCoreError } from '@/lib/access-core/errores'
import { abrirSalida, describirApertura } from '@/lib/access-core/salidas'
import { MSG_NO_PERMISO, runAction } from '@/lib/auth/run-action'
import { ROLES } from '@/lib/constants'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  MSG_DOMICILIO_INVALIDO,
  MSG_ERROR_APERTURA,
  MSG_LIMITE,
  MSG_NO_DISPONIBLE,
  MSG_SIN_TITULAR,
  requestedByVigilancia,
  validarApertura,
} from './motivos'

/** Mismo límite que la app móvil (`/api/app/domicilios/[id]/aperturas`). */
const LIMITE = 10
const VENTANA_SEGUNDOS = 60
const DETALLE_SIN_TITULAR = 'sin titular de vigilancia'

type Resultado = 'opened' | 'denied' | 'failed' | 'timeout' | 'no_disponible' | 'limite' | 'error'
export type StatusCaseta = 'opened' | 'denied' | 'failed' | 'timeout'

/**
 * Apertura desde caseta (spec 2026-11-30 §4.4): abre con el titular "Vigilancia WEADMI" del
 * fraccionamiento y registra en `aperturas_remotas` con `origen = 'vigilancia'`.
 */
export async function abrirDesdeCaseta(
  salidaId: string,
  motivo: string,
  domicilioId?: number | null,
  nota?: string | null,
): Promise<ActionResult<{ status: StatusCaseta }>> {
  return runAction([ROLES.VIGILANCIA], async (user) => {
    const fid = user.fraccionamientoId
    if (fid == null) return fail(MSG_NO_PERMISO)
    if (typeof salidaId !== 'string' || salidaId.trim() === '' || salidaId.length > 200) return fail(MSG_NO_DISPONIBLE)
    const v = validarApertura(motivo, domicilioId, nota)
    if (!v.ok) return fail(v.error)
    const datos = v.datos

    const admin = createAdminClient()
    // Solo las salidas habilitadas para vigilancia en la consola (vigilancia_salidas).
    const [{ data: salida, error: eSalida }, { data: fracc, error: eFracc }] = await Promise.all([
      admin
        .from('vigilancia_salidas')
        .select('salida_id, nombre')
        .eq('fraccionamiento_id', fid)
        .eq('salida_id', salidaId)
        .maybeSingle(),
      admin.from('fraccionamientos').select('instalacion_id, titular_vigilancia_id').eq('id', fid).maybeSingle(),
    ])
    if (eSalida) throw new Error(eSalida.message)
    if (eFracc) throw new Error(eFracc.message)
    if (!salida) return fail(MSG_NO_DISPONIBLE)
    const titularId = fracc?.titular_vigilancia_id ?? null

    if (datos.domicilioId !== null) {
      const { data: dom, error: eDom } = await admin
        .from('domicilios')
        .select('id')
        .eq('id', datos.domicilioId)
        .eq('fraccionamiento_id', fid)
        .maybeSingle()
      if (eDom) throw new Error(eDom.message)
      if (!dom) return fail(MSG_DOMICILIO_INVALIDO)
    }

    // La auditoría nunca cambia la respuesta.
    const auditar = async (resultado: Resultado, detalle: string | null = null) => {
      try {
        const { error } = await admin.from('aperturas_remotas').insert({
          fraccionamiento_id: fid,
          domicilio_id: datos.domicilioId,
          boton_id: null,
          salida_id: salida.salida_id,
          salida_nombre: salida.nombre,
          user_id: user.id,
          resultado,
          detalle: detalle === null ? null : String(detalle).slice(0, 500),
          origen: 'vigilancia',
          motivo: datos.motivo,
          nota: datos.nota,
        })
        if (error) console.error('No se pudo registrar la apertura de vigilancia', error)
      } catch (e) {
        console.error('No se pudo registrar la apertura de vigilancia', e)
      }
    }

    // Sin titular no se llama a access-core, pero el intento queda en la bitácora.
    if (!titularId) {
      await auditar('no_disponible', DETALLE_SIN_TITULAR)
      return fail(MSG_SIN_TITULAR)
    }

    const desde = new Date(Date.now() - VENTANA_SEGUNDOS * 1000).toISOString()
    const { count, error: eCount } = await admin
      .from('aperturas_remotas')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .gte('created_at', desde)
    if (eCount) throw new Error(eCount.message)
    if ((count ?? 0) >= LIMITE) {
      await auditar('limite')
      return fail(MSG_LIMITE)
    }

    const instalacionId = fracc?.instalacion_id ?? null
    if (!instalacionId) {
      await auditar('no_disponible')
      return fail(MSG_NO_DISPONIBLE)
    }

    let res: Awaited<ReturnType<typeof abrirSalida>>
    try {
      res = await abrirSalida(instalacionId, salida.salida_id, {
        holderId: titularId,
        requestedBy: requestedByVigilancia(user.userName),
      })
    } catch (e) {
      if (e instanceof AccessCoreError && e.status === 404) {
        await auditar('no_disponible', e.message)
        return fail(MSG_NO_DISPONIBLE)
      }
      if (e instanceof AccessCoreError && e.status === 429) {
        await auditar('limite', e.message)
        return fail(MSG_LIMITE)
      }
      await auditar('error', e instanceof Error ? e.message : String(e))
      return fail(MSG_ERROR_APERTURA)
    }
    await auditar(res.status, describirApertura(res))
    return ok({ status: res.status })
  })
}
