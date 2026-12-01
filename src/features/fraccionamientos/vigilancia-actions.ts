'use server'

import { revalidatePath } from 'next/cache'
import * as api from '@/lib/access-core'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runSuperAdminAction } from '@/lib/auth/run-action'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { llaveAsignar } from '@/features/sincronizacion/permisos-lote'
import { MSG_SINCRONIZACION_EN_CURSO } from './messages'
import { getConfigVigilanciaDb, NOMBRE_TITULAR_VIGILANCIA } from './vigilancia'
import {
  MSG_NOMBRE_SALIDA,
  MSG_SALIDA_VIGILANCIA_NO_EXISTE,
  MSG_SALIDAS_REPETIDAS,
  NOMBRE_SALIDA_MAX,
  type SalidaVigilancia,
} from './vigilancia-salidas'

const MSG_SIN_INSTALACION = 'Vincula una instalación de access-core primero.'
const MSG_SIN_TITULAR_VIGILANCIA = 'Crea el titular de vigilancia primero.'
const MSG_ERROR_ACCESS_CORE = 'No se pudo sincronizar con access-core. Intenta de nuevo.'
const MSG_NO_EXISTE = 'El fraccionamiento ya no existe. Recarga la página.'
const MSG_PERFIL = 'El permiso elegido ya no existe en access-core. Recarga la página.'

const revalidar = (id: number) => revalidatePath(`/admin/fraccionamientos/${id}`, 'layout')

function errorApi(e: unknown): ActionResult<never> {
  if (e instanceof api.AccessCoreError || e instanceof api.AccessCoreNoConfigurado) {
    console.error(e)
    return fail(MSG_ERROR_ACCESS_CORE)
  }
  throw e
}

/** Crea en access-core el titular persona "Vigilancia WEADMI". Idempotente: si ya hay id, no crea otro. */
export async function crearTitularVigilancia(fraccionamientoId: number): Promise<ActionResult<{ id: string }>> {
  return runSuperAdminAction(async () => {
    const supabase = await createClient()
    const f = await getConfigVigilanciaDb(supabase, fraccionamientoId)
    if (!f) return fail(MSG_NO_EXISTE)
    if (!f.instalacion_id) return fail(MSG_SIN_INSTALACION)
    if (f.titular_vigilancia_id) {
      // Si el titular guardado ya no existe en access-core (lo borraron allá), se limpia y se crea otro.
      try {
        await api.obtenerTitular(f.instalacion_id, f.titular_vigilancia_id)
        return ok({ id: f.titular_vigilancia_id })
      } catch (e) {
        if (!(e instanceof api.AccessCoreError && e.status === 404)) return errorApi(e)
      }
      const { error: errLimpiar } = await supabase
        .from('fraccionamientos')
        .update({ titular_vigilancia_id: null, perfil_vigilancia_id: null })
        .eq('id', fraccionamientoId)
        .eq('titular_vigilancia_id', f.titular_vigilancia_id)
      if (errLimpiar) throw new Error(errLimpiar.message)
    }
    let id: string
    try {
      // Llave por intento: una llave fija por fraccionamiento hacía que access-core devolviera (24 h) el
      // titular de una creación anterior aunque ya se hubiera borrado. Los duplicados por doble clic se
      // evitan con la actualización condicional de abajo y la compensación.
      const r = await api.crearTitular(
        f.instalacion_id,
        { kind: 'persona', name: NOMBRE_TITULAR_VIGILANCIA },
        `titular-vigilancia:${fraccionamientoId}:${f.instalacion_id}:${crypto.randomUUID()}`,
      )
      id = r.id
    } catch (e) {
      return errorApi(e)
    }
    // Solo se guarda si nadie lo guardó mientras tanto.
    const { data, error } = await supabase
      .from('fraccionamientos')
      .update({ titular_vigilancia_id: id })
      .eq('id', fraccionamientoId)
      .is('titular_vigilancia_id', null)
      .select('titular_vigilancia_id')
    if (error) throw new Error(error.message)
    revalidar(fraccionamientoId)
    if (!data?.length) {
      // Otro intento guardó primero: se borra en access-core el titular que este intento creó de más.
      try {
        await api.borrarTitular(f.instalacion_id, id, `titular-vigilancia-sobrante:${id}`)
      } catch (e) {
        console.error(`No se pudo borrar el titular de vigilancia sobrante ${id}`, e)
      }
      const actual = await getConfigVigilanciaDb(supabase, fraccionamientoId)
      if (!actual?.titular_vigilancia_id) return fail(MSG_NO_EXISTE)
      return ok({ id: actual.titular_vigilancia_id })
    }
    return ok({ id })
  })
}

/**
 * Asigna el titular de vigilancia al perfil elegido y lo quita de cualquier otro, leyendo la lista actual de
 * cada perfil para no pisar a los demás titulares (mismo PUT que la sincronización).
 */
export async function guardarPerfilVigilancia(fraccionamientoId: number, perfilId: string): Promise<ActionResult> {
  return runSuperAdminAction(async () => {
    if (typeof perfilId !== 'string' || perfilId.trim() === '') return fail('Elige un permiso.')
    const supabase = await createClient()
    // El PUT de perfiles se hace con el lease de sincronización del fraccionamiento: así no se cruza con el
    // trabajador, que lee y reescribe las mismas listas (lectura-modificación-escritura).
    const admin = createAdminClient()
    const token = crypto.randomUUID()
    const lease = await admin.rpc('adquirir_sincronizacion', { p_fraccionamiento_id: fraccionamientoId, p_token: token })
    if (lease.error) throw new Error(lease.error.message)
    if (lease.data !== true) return fail(MSG_SINCRONIZACION_EN_CURSO)
    try {
      return await guardarConLease(supabase, fraccionamientoId, perfilId)
    } finally {
      const r = await admin.rpc('liberar_sincronizacion', { p_fraccionamiento_id: fraccionamientoId, p_token: token })
      if (r.error) console.error('No se pudo liberar el lease de sincronización', r.error)
    }
  })
}

async function guardarConLease(
  supabase: Awaited<ReturnType<typeof createClient>>,
  fraccionamientoId: number,
  perfilId: string,
): Promise<ActionResult> {
  const f = await getConfigVigilanciaDb(supabase, fraccionamientoId)
  if (!f) return fail(MSG_NO_EXISTE)
  if (!f.instalacion_id) return fail(MSG_SIN_INSTALACION)
  const titular = f.titular_vigilancia_id
  if (!titular) return fail(MSG_SIN_TITULAR_VIGILANCIA)
  try {
    const perfiles = await api.listarPerfiles(f.instalacion_id)
    if (!perfiles.some((p) => p.id === perfilId)) return fail(MSG_PERFIL)
    // Primero agregar al nuevo, luego quitar de los demás: nunca queda sin perfil por un fallo a medias.
    const orden = [...perfiles].sort((a, b) => (a.id === perfilId ? -1 : b.id === perfilId ? 1 : 0))
    for (const p of orden) {
      const tiene = p.holder_ids.includes(titular)
      let final: string[] | null = null
      if (p.id === perfilId && !tiene) final = [...p.holder_ids, titular]
      else if (p.id !== perfilId && tiene) final = p.holder_ids.filter((h) => h !== titular)
      if (!final) continue
      await api.asignarTitulares(f.instalacion_id, p.id, final, llaveAsignar(p.id, final))
    }
  } catch (e) {
    return errorApi(e)
  }
  const { error } = await supabase
    .from('fraccionamientos')
    .update({ perfil_vigilancia_id: perfilId })
    .eq('id', fraccionamientoId)
  if (error) throw new Error(error.message)
  revalidar(fraccionamientoId)
  return ok(undefined)
}

/**
 * Reemplaza las salidas que vigilancia puede abrir desde caseta (independientes de los botones de la app).
 * Cada salida debe existir en la instalación vinculada; el orden es el de la lista.
 */
export async function guardarSalidasVigilancia(
  fraccionamientoId: number,
  items: SalidaVigilancia[],
): Promise<ActionResult> {
  return runSuperAdminAction(async () => {
    if (!Array.isArray(items)) return fail(MSG_SALIDA_VIGILANCIA_NO_EXISTE)
    const limpios: SalidaVigilancia[] = []
    for (const it of items) {
      if (!it || typeof it.salidaId !== 'string' || it.salidaId === '') return fail(MSG_SALIDA_VIGILANCIA_NO_EXISTE)
      const nombre = typeof it.nombre === 'string' ? it.nombre.trim() : ''
      if (nombre.length < 1 || nombre.length > NOMBRE_SALIDA_MAX) return fail(MSG_NOMBRE_SALIDA)
      limpios.push({ salidaId: it.salidaId, nombre })
    }
    if (new Set(limpios.map((i) => i.salidaId)).size !== limpios.length) return fail(MSG_SALIDAS_REPETIDAS)

    const supabase = await createClient()
    const f = await getConfigVigilanciaDb(supabase, fraccionamientoId)
    if (!f) return fail(MSG_NO_EXISTE)
    if (!f.instalacion_id) return fail(MSG_SIN_INSTALACION)
    if (limpios.length) {
      let existentes: Set<string>
      try {
        existentes = new Set((await api.listarSalidas(f.instalacion_id)).map((s) => s.id))
      } catch (e) {
        return errorApi(e)
      }
      if (limpios.some((i) => !existentes.has(i.salidaId))) return fail(MSG_SALIDA_VIGILANCIA_NO_EXISTE)
    }

    const { error: eBorrar } = await supabase.from('vigilancia_salidas').delete().eq('fraccionamiento_id', fraccionamientoId)
    if (eBorrar) throw new Error(eBorrar.message)
    if (limpios.length) {
      const { error } = await supabase.from('vigilancia_salidas').insert(
        limpios.map((i, orden) => ({
          fraccionamiento_id: fraccionamientoId,
          salida_id: i.salidaId,
          nombre: i.nombre,
          orden,
        })),
      )
      if (error) throw new Error(error.message)
    }
    revalidar(fraccionamientoId)
    return ok(undefined)
  })
}
