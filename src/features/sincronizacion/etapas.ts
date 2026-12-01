import { recursoDe } from './operaciones'
import type { Tarea } from './tipos'

export type Etapa = 'titulares' | 'permisos' | 'tarjetas' | 'controles' | 'telefonos' | 'individual'

/** Orden en que se recorren las etapas de cada vuelta. */
export const ETAPAS: readonly Etapa[] = ['titulares', 'permisos', 'tarjetas', 'controles', 'telefonos', 'individual']

export function etapaDe(t: Tarea): Etapa {
  if (t.entidad === 'domicilio' && t.operacion === 'asignar') return 'permisos'
  return recursoDe(t) ?? 'individual'
}

/**
 * Tareas elegibles por etapa en esta vuelta, en orden de `created_at`. `tareas` son las que siguen pendientes
 * en la corrida. Una tarea entra si `listas(t)` y si toda tarea anterior de su domicilio va en una etapa igual
 * o anterior; una anterior que no entra bloquea a las posteriores de su domicilio.
 *
 * Las tareas encoladas en un mismo `insert` comparten `created_at`: el empate se rompe por etapa, así el
 * `domicilio crear` va antes que su `asignar` o `reconciliar`. Además, `domicilio crear` nunca espera a
 * tareas anteriores de su domicilio: todas dependen de él y él de ninguna (si esperara, se atoraría).
 */
export function planificarVuelta(tareas: Tarea[], listas: (t: Tarea) => boolean): Map<Etapa, Tarea[]> {
  const plan = new Map<Etapa, Tarea[]>(ETAPAS.map((e) => [e, []]))
  const ordenadas = [...tareas].sort(
    (a, b) =>
      a.created_at.localeCompare(b.created_at) || ETAPAS.indexOf(etapaDe(a)) - ETAPAS.indexOf(etapaDe(b)),
  )
  // Por domicilio: índice de etapa máximo de las anteriores, o Infinity si alguna quedó fuera.
  const maximo = new Map<number, number>()
  for (const t of ordenadas) {
    const etapa = etapaDe(t)
    const i = ETAPAS.indexOf(etapa)
    const d = t.domicilio_id
    if (d == null) {
      if (listas(t)) plan.get(etapa)!.push(t)
      continue
    }
    const previo = maximo.get(d) ?? -1
    const esCrear = t.entidad === 'domicilio' && t.operacion === 'crear'
    const entra = listas(t) && (esCrear || previo <= i)
    if (entra) plan.get(etapa)!.push(t)
    maximo.set(d, entra ? Math.max(previo, i) : Infinity)
  }
  return plan
}
