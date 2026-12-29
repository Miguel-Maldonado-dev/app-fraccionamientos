'use server'

import { ok, type ActionResult } from '@/lib/action-result'
import { runAction } from '@/lib/auth/run-action'
import { ROLES } from '@/lib/constants'
import { createClient } from '@/lib/supabase/server'
import { buscarDomiciliosVigilancia } from '@/features/domicilios/vigilancia'
import type { DomicilioOpcion } from './components/aperturas-caseta'

/** Búsqueda de domicilio del diálogo de apertura: en SQL y como máximo 50 resultados. */
export async function buscarDomiciliosApertura(busqueda: string): Promise<ActionResult<DomicilioOpcion[]>> {
  return runAction([ROLES.VIGILANCIA], async () => {
    const filas = await buscarDomiciliosVigilancia(await createClient(), String(busqueda ?? '').slice(0, 200))
    return ok(
      filas.map((d) => ({
        id: d.domicilioId,
        direccion: d.direccion,
        residente: d.residentePrincipal,
        esServicio: d.esServicio,
      })),
    )
  })
}
