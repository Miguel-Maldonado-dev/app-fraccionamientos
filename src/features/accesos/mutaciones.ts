import { fail, ok, type ActionResult } from '@/lib/action-result'
import { falloDeAlta } from '@/features/fraccionamientos/limites'
import { createClient } from '@/lib/supabase/server'
import type { TablesInsert } from '@/lib/supabase/types'
import { encolar, instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import type { OpcionesCrear } from '@/features/domicilios/mutaciones'
import type { Entidad, Operacion } from '@/features/sincronizacion/tipos'
import { revalidar } from './revalidar'
import { MSG_ACCESO_NO_ENCONTRADO, MSG_TELEFONO_DE_RESIDENTE } from './messages'
import { descripcionTarjetaSchema, tarjetaSchema, type TarjetaInput } from './schemas'

/*
 * Lógica de escritura de teléfonos (solo borrar) y tarjetas compartida por las acciones del fraccionamiento
 * (`./actions`) y las de la consola del super admin. No es `'use server'`: no verifica rol y no
 * debe exponerse como acción. `fraccionamientoId` es `null` para el fraccionamiento (RLS limita al
 * suyo) y el id explícito para la consola: entonces filtra por él (también al contar contra el
 * límite) y lo incluye al insertar.
 */
type Fraccionamiento = number | null

type Supabase = Awaited<ReturnType<typeof createClient>>

/*
 * Teléfonos: salen solos del teléfono de cada residente (ver `residentes/telefono-acceso`). Aquí solo
 * se elimina el alta manual antiguo (`residente_id` null); los de residentes se gestionan editando
 * al residente. Como en las tarjetas, el `borrar` se encola ANTES del delete.
 */
export async function eliminarTelefonoEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  domicilioId: number,
): Promise<ActionResult> {
  const supabase = await createClient()
  let leer = supabase.from('telefonos_acceso').select('id, domicilio_id, telefono_id, residente_id').eq('id', id)
  if (fraccionamientoId !== null) leer = leer.eq('fraccionamiento_id', fraccionamientoId)
  const { data: actual, error: errLeer } = await leer.maybeSingle()
  if (errLeer) throw new Error(errLeer.message)
  if (!actual) return fail(MSG_ACCESO_NO_ENCONTRADO)
  if (actual.residente_id !== null) return fail(MSG_TELEFONO_DE_RESIDENTE)

  // Sin `telefono_id` el número nunca llegó a access-core (o su alta sigue en la cola): no hay qué borrar allá.
  let fid = actual.telefono_id
    ? await encolarAcceso(supabase, fraccionamientoId, 'telefono', actual, 'borrar', { telefono_id: actual.telefono_id })
    : null

  let q = supabase.from('telefonos_acceso').delete().eq('id', id)
  if (fraccionamientoId !== null) q = q.eq('fraccionamiento_id', fraccionamientoId)
  // El borrado devuelve el `telefono_id` de ese momento: si su alta terminó entre la lectura y el borrado, el
  // número se encola aquí (la fila ya no existe: sin `entidad_id`, con el id externo en la carga).
  const { data: borradas, error } = await q.select('id, domicilio_id, telefono_id')
  if (error) throw new Error(error.message)
  const tardia = !actual.telefono_id ? (borradas ?? []).find((t) => t.telefono_id) : undefined
  if (tardia) {
    fid = await encolarAcceso(supabase, fraccionamientoId, 'telefono', { id: null, domicilio_id: tardia.domicilio_id }, 'borrar', {
      telefono_id: tardia.telefono_id,
    })
  }

  if (fid !== null) dispararSincronizacion(fid)
  revalidar(fraccionamientoId, domicilioId)
  return ok(undefined)
}

// ---------------------------------------------------------------------------
// Tarjetas: cada escritura encola su tarea de sincronización con access-core si el fraccionamiento
// tiene instalación. `crear` encola después de insertar (la política exige la fila); `actualizar` y
// `borrar` encolan ANTES de escribir, para que un fallo de la escritura no pierda la tarea.

async function encolarAcceso(
  supabase: Supabase,
  fraccionamientoId: Fraccionamiento,
  entidad: Extract<Entidad, 'tarjeta' | 'telefono'>,
  fila: { id: number | null; domicilio_id: number },
  operacion: Extract<Operacion, 'crear' | 'actualizar' | 'borrar'>,
  carga?: Record<string, unknown>,
): Promise<number | null> {
  const inst = await instalacionDe(supabase, fraccionamientoId)
  if (!inst) return null
  await encolar(supabase, [
    {
      fraccionamientoId: inst.fid,
      domicilioId: fila.domicilio_id,
      entidad,
      entidadId: fila.id,
      operacion,
      ...(carga && { carga }),
    },
  ])
  return inst.fid
}

/** La tarjeta del fraccionamiento (RLS o el `fraccionamientoId` explícito), o `null` si ya no existe. */
async function leerTarjeta(supabase: Supabase, fraccionamientoId: Fraccionamiento, id: number) {
  let q = supabase.from('tarjetas_acceso').select('id, domicilio_id, tarjeta_id').eq('id', id)
  if (fraccionamientoId !== null) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await q.maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

export async function crearTarjetaEn(
  fraccionamientoId: Fraccionamiento,
  domicilioId: number,
  input: TarjetaInput,
  { disparar = true }: OpcionesCrear = {},
): Promise<ActionResult> {
  const parsed = tarjetaSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)

  const supabase = await createClient()
  // El tope de tarjetas por domicilio lo valida la base (trigger) al insertar.
  const fila: TablesInsert<'tarjetas_acceso'> = {
    domicilio_id: domicilioId,
    numero: parsed.data.numero,
    descripcion: parsed.data.descripcion || null,
  }
  if (fraccionamientoId !== null) fila.fraccionamiento_id = fraccionamientoId
  const { data: creada, error } = await supabase
    .from('tarjetas_acceso')
    .insert(fila)
    .select('id')
    .single()
  if (error) return falloDeAlta(error)

  let fid: number | null
  try {
    fid = await encolarAcceso(supabase, fraccionamientoId, 'tarjeta', { id: creada.id, domicilio_id: domicilioId }, 'crear')
  } catch (e) {
    // Sin tarea, la tarjeta no llegaría a access-core: se deshace para que el usuario pueda reintentar.
    const { error: errBorrar } = await supabase.from('tarjetas_acceso').delete().eq('id', creada.id)
    if (errBorrar) console.error(`No se pudo deshacer la tarjeta ${creada.id}: ${errBorrar.message}`)
    throw e
  }
  if (fid !== null && disparar) dispararSincronizacion(fid)

  revalidar(fraccionamientoId, domicilioId)
  return ok(undefined)
}

/** Solo cambia la descripción: el número no se edita (para cambiarlo se borra y se crea otra). */
export async function actualizarTarjetaEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  domicilioId: number,
  descripcion: string,
): Promise<ActionResult> {
  const parsed = descripcionTarjetaSchema.safeParse(descripcion)
  if (!parsed.success) return fail(parsed.error.issues[0].message)

  const supabase = await createClient()
  const actual = await leerTarjeta(supabase, fraccionamientoId, id)
  if (!actual) return fail(MSG_ACCESO_NO_ENCONTRADO)
  const fid = await encolarAcceso(supabase, fraccionamientoId, 'tarjeta', actual, 'actualizar')

  let q = supabase.from('tarjetas_acceso').update({ descripcion: parsed.data || null }).eq('id', id)
  if (fraccionamientoId !== null) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { error } = await q
  if (error) throw new Error(error.message)

  if (fid !== null) dispararSincronizacion(fid)
  revalidar(fraccionamientoId, domicilioId)
  return ok(undefined)
}

export async function eliminarTarjetaEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  domicilioId: number,
): Promise<ActionResult> {
  const supabase = await createClient()
  const actual = await leerTarjeta(supabase, fraccionamientoId, id)
  if (!actual) return fail(MSG_ACCESO_NO_ENCONTRADO)
  // La política de la cola exige que la fila exista: el `borrar` va antes del delete, con el id externo.
  const fid = await encolarAcceso(supabase, fraccionamientoId, 'tarjeta', actual, 'borrar', { tarjeta_id: actual.tarjeta_id })

  let q = supabase.from('tarjetas_acceso').delete().eq('id', id)
  if (fraccionamientoId !== null) q = q.eq('fraccionamiento_id', fraccionamientoId)
  const { error } = await q
  if (error) throw new Error(error.message)

  if (fid !== null) dispararSincronizacion(fid)
  revalidar(fraccionamientoId, domicilioId)
  return ok(undefined)
}
