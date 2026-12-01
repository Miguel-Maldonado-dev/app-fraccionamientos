import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { topeDelError } from '@/features/fraccionamientos/limites'
import { encolar, instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import type { TareaNueva } from '@/features/sincronizacion/tipos'
import { normalizarTelefono } from './telefono'

/** El teléfono no se registró porque el domicilio llegó a su tope de teléfonos (`max`). */
export type TelefonoOmitido = { telefonoOmitido: true; max: number }

export type SincronizarTelefonoInput = {
  residenteId: number
  domicilioId: number
  fraccionamientoId: number
  telefonoAnterior: string | null
  telefonoNuevo: string | null
  /** El nombre del residente cambió: si su número ya está en access-core se encola `telefono actualizar`. */
  nombreCambio?: boolean
}

/** `disparar: false` cuando el llamador dispara la sincronización una vez al final (p. ej. carga masiva). */
export type OpcionesSincronizar = { disparar?: boolean }

const valido = (t: string | null) => (t ? normalizarTelefono(t) : null)

/*
 * El teléfono del residente (con o sin app) es un número de acceso (`telefonos_acceso`) del
 * domicilio si tiene 10 dígitos y su tipo de cuota habilita el medio `telefono`; si no, el residente
 * se guarda igual (el teléfono también es de contacto). Los cambios se encolan para access-core
 * (solo si el fraccionamiento tiene instalación) y se dispara la sincronización una vez.
 * Recibe el cliente service-role (los tesoreros no escriben `telefonos_acceso` con RLS); el
 * llamador ya validó que el residente es del usuario.
 */
export async function sincronizarTelefonoAcceso(
  client: SupabaseClient<Database>,
  { residenteId, domicilioId, fraccionamientoId, telefonoAnterior, telefonoNuevo, nombreCambio = false }: SincronizarTelefonoInput,
  { disparar = true }: OpcionesSincronizar = {},
): Promise<TelefonoOmitido | null> {
  const nuevo = valido(telefonoNuevo)
  if (!valido(telefonoAnterior) && !nuevo) return null

  const tareas: TareaNueva[] = []
  let inst: Awaited<ReturnType<typeof instalacionDe>> | undefined
  const instalacion = async () => (inst === undefined ? (inst = await instalacionDe(client, fraccionamientoId)) : inst)
  let omitido: TelefonoOmitido | null = null

  try {
    // Cualquier fila de este residente que no sea el número nuevo en este domicilio sobra (así, dos
    // cambios seguidos dejan una sola fila viva). Las filas manuales (`residente_id` null) no se tocan.
    const { data: propias, error: propiasError } = await client
      .from('telefonos_acceso')
      .select('id, domicilio_id, telefono, telefono_id')
      .eq('residente_id', residenteId)
    if (propiasError) throw new Error(propiasError.message)
    const sobran = (propias ?? []).filter((t) => t.telefono !== nuevo || t.domicilio_id !== domicilioId)
    if (sobran.length > 0) {
      const conExterno = sobran.filter((t) => t.telefono_id)
      // La tarea `borrar` se encola ANTES de borrar la fila (la validación de la cola exige que exista).
      if (conExterno.length > 0 && (await instalacion())) {
        const borrados: TareaNueva[] = conExterno.map((t) => ({
          fraccionamientoId,
          domicilioId: t.domicilio_id,
          entidad: 'telefono',
          entidadId: t.id,
          operacion: 'borrar',
          carga: { telefono_id: t.telefono_id },
        }))
        await encolar(client, borrados)
        tareas.push(...borrados)
      }
      // El borrado devuelve el `telefono_id` de ese momento: si el `crear` de una fila terminó entre la lectura
      // y el borrado, su número se encola aquí (sin fila ya: `entidad_id` null y el id externo en la carga).
      const { data: borradas, error } = await client
        .from('telefonos_acceso')
        .delete()
        .in('id', sobran.map((t) => t.id))
        .select('id, domicilio_id, telefono_id')
      if (error) throw new Error(error.message)
      const yaEncoladas = new Set(conExterno.map((t) => t.id))
      const tardias = (borradas ?? []).filter((t) => t.telefono_id && !yaEncoladas.has(t.id))
      if (tardias.length > 0 && (await instalacion())) {
        const borrados: TareaNueva[] = tardias.map((t) => ({
          fraccionamientoId,
          domicilioId: t.domicilio_id,
          entidad: 'telefono',
          entidadId: null,
          operacion: 'borrar',
          carga: { telefono_id: t.telefono_id },
        }))
        await encolar(client, borrados)
        tareas.push(...borrados)
      }
    }

    // Cambio de nombre con el mismo número: la `description` en access-core es el nombre del residente.
    if (nombreCambio && nuevo) {
      const vigentes = (propias ?? []).filter((t) => t.telefono === nuevo && t.domicilio_id === domicilioId && t.telefono_id)
      if (vigentes.length > 0 && (await instalacion())) {
        const actualizados: TareaNueva[] = vigentes.map((t) => ({
          fraccionamientoId,
          domicilioId,
          entidad: 'telefono',
          entidadId: t.id,
          operacion: 'actualizar',
        }))
        await encolar(client, actualizados)
        tareas.push(...actualizados)
      }
    }

    if (nuevo) omitido = await registrar(client, { residenteId, domicilioId, fraccionamientoId, nuevo }, instalacion, tareas)
  } finally {
    if (tareas.length > 0 && disparar) dispararSincronizacion(fraccionamientoId)
  }
  return omitido
}

/*
 * Crea los números de acceso que le faltan al domicilio a partir del teléfono de sus residentes (p. ej. al
 * asignarle o cambiarle el tipo de cuota, o cuando su tipo de cuota pasa a habilitar `telefono`). Solo si el
 * medio `telefono` queda habilitado; no duplica números ya registrados y se detiene al llegar al tope (el
 * principal primero). Encola `telefono crear` por cada fila nueva si hay instalación. Cliente service-role.
 */
export async function registrarTelefonosDomicilio(
  client: SupabaseClient<Database>,
  { domicilioId, fraccionamientoId }: { domicilioId: number; fraccionamientoId: number },
  { disparar = true }: OpcionesSincronizar = {},
): Promise<TelefonoOmitido | null> {
  if (!(await telefonoHabilitado(client, domicilioId))) return null
  const { data: residentes, error } = await client
    .from('residentes')
    .select('id, telefono')
    .eq('domicilio_id', domicilioId)
    .not('telefono', 'is', null)
    .order('es_principal', { ascending: false, nullsFirst: false })
    .order('id')
  if (error) throw new Error(error.message)

  const tareas: TareaNueva[] = []
  let inst: Awaited<ReturnType<typeof instalacionDe>> | undefined
  const instalacion = async () => (inst === undefined ? (inst = await instalacionDe(client, fraccionamientoId)) : inst)
  try {
    for (const r of residentes ?? []) {
      const nuevo = valido(r.telefono)
      if (!nuevo) continue
      const omitido = await insertarTelefono(client, { residenteId: r.id, domicilioId, fraccionamientoId, nuevo }, instalacion, tareas)
      if (omitido) return omitido
    }
    return null
  } finally {
    if (tareas.length > 0 && disparar) dispararSincronizacion(fraccionamientoId)
  }
}

/** Si el tipo de cuota del domicilio habilita el medio `telefono` (sin tipo de cuota, no). */
async function telefonoHabilitado(client: SupabaseClient<Database>, domicilioId: number): Promise<boolean> {
  const { data: asignacion, error: asignacionError } = await client
    .from('domicilio_concepto')
    .select('concepto_id')
    .eq('domicilio_id', domicilioId)
    .maybeSingle()
  if (asignacionError) throw new Error(asignacionError.message)
  if (!asignacion) return false

  const { data: acceso, error: accesoError } = await client
    .from('concepto_pago_acceso')
    .select('medios')
    .eq('concepto_pago_id', asignacion.concepto_id)
    .maybeSingle()
  if (accesoError) throw new Error(accesoError.message)
  return !!acceso?.medios.includes('telefono')
}

type Registro = { residenteId: number; domicilioId: number; fraccionamientoId: number; nuevo: string }

async function registrar(
  client: SupabaseClient<Database>,
  registro: Registro,
  instalacion: () => Promise<unknown>,
  tareas: TareaNueva[],
): Promise<TelefonoOmitido | null> {
  if (!(await telefonoHabilitado(client, registro.domicilioId))) return null
  return insertarTelefono(client, registro, instalacion, tareas)
}

async function insertarTelefono(
  client: SupabaseClient<Database>,
  { residenteId, domicilioId, fraccionamientoId, nuevo }: Registro,
  instalacion: () => Promise<unknown>,
  tareas: TareaNueva[],
): Promise<TelefonoOmitido | null> {
  const { data: existente, error: existenteError } = await client
    .from('telefonos_acceso')
    .select('id')
    .eq('domicilio_id', domicilioId)
    .eq('telefono', nuevo)
    .limit(1)
  if (existenteError) throw new Error(existenteError.message)
  // Ya registrado (a mano o por este residente): no se reclama ni se duplica.
  if ((existente ?? []).length > 0) return null

  const { data: creada, error } = await client
    .from('telefonos_acceso')
    .insert({ domicilio_id: domicilioId, telefono: nuevo, fraccionamiento_id: fraccionamientoId, residente_id: residenteId })
    .select('id')
    .single()
  if (error) {
    // Tope de teléfonos del domicilio: el residente se guarda sin número de acceso.
    const max = topeDelError(error)
    if (max !== null) return { telefonoOmitido: true, max }
    throw new Error(error.message)
  }
  if (await instalacion()) {
    const tarea: TareaNueva = { fraccionamientoId, domicilioId, entidad: 'telefono', entidadId: creada.id, operacion: 'crear' }
    await encolar(client, [tarea])
    tareas.push(tarea)
  }
  return null
}
