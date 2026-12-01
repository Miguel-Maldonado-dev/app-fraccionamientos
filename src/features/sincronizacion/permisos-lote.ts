import 'server-only'
import { createHash } from 'node:crypto'
import { AccessCoreError, AccessCoreNoConfigurado } from '@/lib/access-core'
import {
  conVigilancia,
  ejecutar,
  MSG_PERFIL_INEXISTENTE,
  MSG_SIN_TITULAR,
  vigilanciaDe,
  type Contexto,
  type Resultado,
} from './operaciones'
import type { Tarea } from './tipos'

/** Errores que detienen la corrida: se relanzan en vez de asignarse a las tareas. */
function detieneCorrida(e: unknown): boolean {
  return e instanceof AccessCoreNoConfigurado || (e instanceof AccessCoreError && e.status === 429)
}

const comoError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)))

/** Llave del PUT agrupado: el mismo perfil con la misma lista repite la llave; otra lista usa otra. */
export function llaveAsignar(perfilId: string, holderIds: string[]): string {
  const hash = createHash('sha256').update([...holderIds].sort().join(',')).digest('hex')
  return `asignar:${perfilId}:${hash}`
}

type Valida = { tarea: Tarea; domicilioId: number; titular: string; deseado: string | null }

/** `ctx` cuya API cuenta cada llamada (para las reaplicaciones individuales). */
function contando(ctx: Contexto, cuenta: { n: number }): Contexto {
  const api = new Proxy(ctx.api, {
    get(obj, prop, recv) {
      const v = Reflect.get(obj, prop, recv)
      if (typeof v !== 'function') return v
      return (...args: unknown[]) => {
        cuenta.n += 1
        return (v as (...a: unknown[]) => unknown).apply(obj, args)
      }
    },
  })
  return { ...ctx, api }
}

/**
 * Asigna los permisos de varias tareas `domicilio:asignar` con una sola lectura de perfiles y un solo PUT por
 * perfil que cambie. Si el deseado de un domicilio cambia mientras tanto, ese domicilio se reaplica con la
 * asignación individual. Nunca lanza por el error de una tarea; sí relanza `AccessCoreNoConfigurado` y los 429.
 */
export async function asignarEnGrupo(
  ctx: Contexto,
  tareas: Tarea[],
): Promise<{ llamadas: number; resultados: Map<string, Resultado> }> {
  const resultados = new Map<string, Resultado>()
  const cuenta = { n: 0 }
  const fallar = (t: Tarea, e: unknown) => resultados.set(t.id, { ok: false, error: comoError(e) })
  const leerDeseado = async (id: number): Promise<string | null> => {
    const r = await ctx.admin.rpc('perfil_deseado', { p_domicilio_id: id })
    if (r.error) throw new Error(r.error.message)
    return r.data ?? null
  }

  // 1. Titular y perfil deseado de cada domicilio.
  const leidas: Valida[] = []
  for (const tarea of tareas) {
    try {
      if (tarea.domicilio_id == null) throw new Error('La tarea no tiene domicilio')
      const id = tarea.domicilio_id
      const r = await ctx.admin.from('domicilios').select('titular_id').eq('id', id).maybeSingle()
      if (r.error) throw new Error(r.error.message)
      if (!r.data?.titular_id) throw new Error(MSG_SIN_TITULAR)
      leidas.push({ tarea, domicilioId: id, titular: r.data.titular_id, deseado: await leerDeseado(id) })
    } catch (e) {
      fallar(tarea, e)
    }
  }
  if (leidas.length === 0) return { llamadas: cuenta.n, resultados }

  // 2. Titular de vigilancia (se conserva en su perfil) y una sola lectura de perfiles.
  let perfiles: { id: string; holder_ids: string[] }[]
  let vigilancia: Awaited<ReturnType<typeof vigilanciaDe>>
  try {
    vigilancia = await vigilanciaDe(ctx, leidas[0].tarea.fraccionamiento_id)
  } catch (e) {
    for (const v of leidas) fallar(v.tarea, e)
    return { llamadas: cuenta.n, resultados }
  }
  try {
    cuenta.n += 1
    perfiles = await ctx.api.listarPerfiles(ctx.instalacionId)
  } catch (e) {
    if (detieneCorrida(e)) throw e
    for (const v of leidas) fallar(v.tarea, e)
    return { llamadas: cuenta.n, resultados }
  }

  // 3. Un deseado que ya no existe falla sin tocar ningún perfil por esa tarea.
  const existentes = new Set(perfiles.map((p) => p.id))
  const validas = leidas.filter((v) => {
    if (v.deseado == null || existentes.has(v.deseado)) return true
    fallar(v.tarea, new Error(MSG_PERFIL_INEXISTENTE))
    return false
  })

  // 4. Lista final por perfil y un PUT por cada perfil que cambie.
  const deseadoDe = new Map(validas.map((v) => [v.titular, v.deseado])) // la última tarea del titular manda
  try {
    for (const p of perfiles) {
      const lista = p.holder_ids.filter((h) => !deseadoDe.has(h) || deseadoDe.get(h) === p.id)
      for (const [titular, deseado] of deseadoDe) {
        if (deseado === p.id && !lista.includes(titular)) lista.push(titular)
      }
      const final = conVigilancia(p.id, lista, vigilancia)
      const cambio = final.length !== p.holder_ids.length || final.some((h) => !p.holder_ids.includes(h))
      if (!cambio) continue
      cuenta.n += 1
      await ctx.api.asignarTitulares(ctx.instalacionId, p.id, final, llaveAsignar(p.id, final))
    }
  } catch (e) {
    // 5. Un PUT fallido: todas las tareas válidas reciben el error.
    if (detieneCorrida(e)) throw e
    for (const v of validas) fallar(v.tarea, e)
    return { llamadas: cuenta.n, resultados }
  }

  // 6. Guardar lo asignado y reaplicar individualmente si el deseado cambió mientras tanto.
  const ctxContado = contando(ctx, cuenta)
  for (const v of validas) {
    try {
      const u = await ctx.admin.from('domicilios').update({ perfil_asignado_id: v.deseado }).eq('id', v.domicilioId)
      if (u.error) throw new Error(u.error.message)
      if ((await leerDeseado(v.domicilioId)) === v.deseado) resultados.set(v.tarea.id, { ok: true })
      else resultados.set(v.tarea.id, await ejecutar(ctxContado, v.tarea))
    } catch (e) {
      fallar(v.tarea, e)
    }
  }
  return { llamadas: cuenta.n, resultados }
}
