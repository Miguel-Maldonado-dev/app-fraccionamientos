import type { SupabaseClient } from '@supabase/supabase-js'
import { TIPO_PAGO } from '@/lib/constants'
import type { Database } from '@/lib/supabase/database.types'
import { leerTodo } from '@/lib/supabase/leer-todo'
import type { BotonGuardado } from '@/features/controles/schemas'
import { getLimitesDomicilio } from '@/features/fraccionamientos/queries'
import { claveControl, normalizarClave, normalizarDireccion, type Snapshot } from './tipos'

/*
 * Lecturas de la carga masiva con el cliente del super admin (RLS lo permite en cualquier
 * fraccionamiento), siempre filtradas por el fraccionamiento explícito. No es `'use server'`.
 */
type Cliente = SupabaseClient<Database>

const LOTE_TELEFONOS = 200

/** Datos existentes del fraccionamiento con las mismas llaves normalizadas que usa `validar`. */
export async function construirSnapshot(
  supabase: Cliente,
  fraccionamientoId: number,
  telefonos: string[],
): Promise<Snapshot> {
  const [domicilios, tipos, tarjetas, controles, conCuenta, limites, fracc] = await Promise.all([
    leerTodo((a, b) =>
      supabase
        .from('domicilios')
        .select('id, direccion, es_servicio')
        .eq('fraccionamiento_id', fraccionamientoId)
        .order('id')
        .range(a, b),
    ),
    leerTodo((a, b) =>
      supabase
        .from('conceptos_pago')
        .select('id, nombre')
        .eq('fraccionamiento_id', fraccionamientoId)
        .eq('tipo_pago_id', TIPO_PAGO.RECURRENTE)
        .order('id')
        .range(a, b),
    ),
    leerTodo((a, b) =>
      supabase
        .from('tarjetas_acceso')
        .select('numero, domicilio_id')
        .eq('fraccionamiento_id', fraccionamientoId)
        .order('id')
        .range(a, b),
    ),
    leerTodo((a, b) =>
      supabase
        .from('controles_acceso')
        .select('domicilio_id, botones')
        .eq('fraccionamiento_id', fraccionamientoId)
        .order('id')
        .range(a, b),
    ),
    telefonosConCuenta(supabase, telefonos),
    getLimitesDomicilio(supabase, fraccionamientoId),
    supabase.from('fraccionamientos').select('max_domicilios').eq('id', fraccionamientoId).maybeSingle(),
  ])
  if (fracc.error) throw new Error(fracc.error.message)

  const mapaControles = new Map<number, string[]>()
  for (const c of controles) {
    const botones = (c.botones ?? []) as unknown as BotonGuardado[]
    const lista = mapaControles.get(c.domicilio_id) ?? []
    lista.push(claveControl(botones.map((b) => Number(b.rf_code))))
    mapaControles.set(c.domicilio_id, lista)
  }
  const tarjetasPorDomicilio = new Map<number, number>()
  for (const t of tarjetas) tarjetasPorDomicilio.set(t.domicilio_id, (tarjetasPorDomicilio.get(t.domicilio_id) ?? 0) + 1)

  return {
    // Completo (incluye cuentas de servicio): sirve para detectar direcciones ya registradas y ligar medios.
    direcciones: new Map(domicilios.map((d) => [normalizarDireccion(d.direccion), d.id])),
    // Las cuentas de servicio no ocupan lugar del tope `max_domicilios` (igual que en la base).
    domiciliosOcupados: domicilios.filter((d) => !d.es_servicio).length,
    tiposCuota: new Map(tipos.map((t) => [normalizarClave(t.nombre), t.id])),
    tarjetas: new Set(tarjetas.map((t) => String(Number(t.numero)))),
    controles: mapaControles,
    telefonosConCuenta: conCuenta,
    tarjetasPorDomicilio,
    limites,
    maxDomicilios: fracc.data?.max_domicilios,
  }
}

/** Cuáles de los teléfonos (10 dígitos) ya tienen cuenta de la app (las cuentas son globales). */
export async function telefonosConCuenta(supabase: Cliente, telefonos: string[]): Promise<Set<string>> {
  const unicos = [...new Set(telefonos)]
  const encontrados = new Set<string>()
  for (let i = 0; i < unicos.length; i += LOTE_TELEFONOS) {
    const { data, error } = await supabase
      .from('cuentas_residente')
      .select('telefono')
      .in('telefono', unicos.slice(i, i + LOTE_TELEFONOS))
    if (error) throw new Error(error.message)
    for (const c of data ?? []) encontrados.add(c.telefono)
  }
  return encontrados
}
