import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import type { TablesInsert } from '@/lib/supabase/types'
import { falloDeAlta } from '@/features/fraccionamientos/limites'
import { prepararEliminacionConAcceso } from './acceso-app'
import { MSG_RESIDENTE_NO_ENCONTRADO, MSG_TELEFONO_CON_ACCESO_APP } from './messages'
import { residenteSchema, type ResidenteInput } from './schemas'
import { normalizarTelefono } from './telefono'
import { sincronizarTelefonoAcceso, type OpcionesSincronizar, type SincronizarTelefonoInput } from './telefono-acceso'

/*
 * Lógica de escritura compartida por las acciones del fraccionamiento (`./actions`) y las de la
 * consola del super admin. No es `'use server'`: no verifica rol y no debe exponerse como acción.
 * `fraccionamientoId` es `null` para el fraccionamiento (RLS limita al suyo) y el id explícito para
 * la consola: entonces filtra por él y lo incluye al insertar.
 */
type Fraccionamiento = number | null

/** El residente visible con el cliente del usuario (RLS), filtrado por fraccionamiento si se da. */
async function residenteActual(fraccionamientoId: Fraccionamiento, id: number) {
  const supabase = await createClient()
  let query = supabase.from('residentes').select('id, nombre, telefono, user_id, domicilio_id, fraccionamiento_id').eq('id', id)
  if (fraccionamientoId !== null) query = query.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await query.maybeSingle()
  if (error) throw new Error(error.message)
  return data
}

/** Sincroniza el número de acceso del residente; solo pide el cliente service-role si hay un número válido. */
async function sincronizarTelefono(input: SincronizarTelefonoInput, opciones: OpcionesSincronizar = {}) {
  if (!normalizarTelefono(input.telefonoAnterior ?? '') && !normalizarTelefono(input.telefonoNuevo ?? '')) return null
  return sincronizarTelefonoAcceso(createAdminClient(), input, opciones)
}

/** `telefonoOmitido`: tope del domicilio si el número de acceso no se registró (como `ResultadoAcceso`). */
export type ResultadoTelefono = { telefonoOmitido: number }

const conOmitido = (omitido: { max: number } | null): ResultadoTelefono | undefined =>
  omitido ? { telefonoOmitido: omitido.max } : undefined

function revalidar(fraccionamientoId: Fraccionamiento, domicilioId: number) {
  if (fraccionamientoId === null) {
    revalidatePath(`/domicilios/${domicilioId}`)
    revalidatePath('/residentes')
    return
  }
  revalidatePath(`/admin/fraccionamientos/${fraccionamientoId}`)
  revalidatePath(`/admin/fraccionamientos/${fraccionamientoId}/domicilios/${domicilioId}`)
}

export async function crearResidenteEn(
  fraccionamientoId: Fraccionamiento,
  domicilioId: number,
  input: ResidenteInput,
): Promise<ActionResult<ResultadoTelefono | void>> {
  const r = await insertarResidente(fraccionamientoId, domicilioId, input)
  return r.ok ? ok(conOmitido(r.data.omitido)) : r
}

/** Como `crearResidenteEn`, pero devuelve el id del residente creado. */
export async function crearResidenteConIdEn(
  fraccionamientoId: Fraccionamiento,
  domicilioId: number,
  input: ResidenteInput,
  opciones: OpcionesSincronizar = {},
): Promise<ActionResult<number>> {
  const r = await insertarResidente(fraccionamientoId, domicilioId, input, opciones)
  return r.ok ? ok(r.data.id) : r
}

async function insertarResidente(
  fraccionamientoId: Fraccionamiento,
  domicilioId: number,
  input: ResidenteInput,
  opciones: OpcionesSincronizar = {},
): Promise<ActionResult<{ id: number; omitido: { max: number } | null }>> {
  const parsed = residenteSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)
  const { nombre, telefono } = parsed.data

  const supabase = await createClient()
  const fila: TablesInsert<'residentes'> = { nombre, telefono: telefono || null, domicilio_id: domicilioId }
  if (fraccionamientoId !== null) fila.fraccionamiento_id = fraccionamientoId
  const { data, error } = await supabase.from('residentes').insert(fila).select('id, fraccionamiento_id').single()
  if (error) return falloDeAlta(error)
  // Su teléfono de 10 dígitos pasa a ser número de acceso del domicilio (si el medio está habilitado).
  const omitido = await sincronizarTelefono(
    {
      residenteId: data.id,
      domicilioId,
      fraccionamientoId: data.fraccionamiento_id,
      telefonoAnterior: null,
      telefonoNuevo: telefono || null,
    },
    opciones,
  )

  revalidar(fraccionamientoId, domicilioId)
  return ok({ id: data.id, omitido })
}

export async function actualizarResidenteEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  domicilioId: number,
  input: ResidenteInput,
): Promise<ActionResult<ResultadoTelefono | void>> {
  const parsed = residenteSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)
  const { nombre, esPrincipal } = parsed.data
  // Si no se puede normalizar (residente sin cuenta) se guarda como se escribió.
  const telefono = parsed.data.telefono ? (normalizarTelefono(parsed.data.telefono) ?? parsed.data.telefono) : null

  const actual = await residenteActual(fraccionamientoId, id)
  if (actual?.user_id) {
    const anterior = actual.telefono ? (normalizarTelefono(actual.telefono) ?? actual.telefono) : null
    if (telefono !== anterior) return fail(MSG_TELEFONO_CON_ACCESO_APP)
  }

  const supabase = await createClient()
  const query = supabase
    .from('residentes')
    .update({ nombre, telefono, es_principal: esPrincipal ?? false })
    .eq('id', id)
  if (fraccionamientoId === null) {
    const { error } = await query
    if (error) throw new Error(error.message)
  } else {
    const { data, error } = await query.eq('fraccionamiento_id', fraccionamientoId).select('id')
    if (error) throw new Error(error.message)
    if ((data ?? []).length === 0) return fail(MSG_RESIDENTE_NO_ENCONTRADO)
  }
  let omitido: { max: number } | null = null
  if (actual) {
    omitido = await sincronizarTelefono({
      residenteId: id,
      domicilioId: actual.domicilio_id,
      fraccionamientoId: actual.fraccionamiento_id,
      telefonoAnterior: actual.telefono,
      telefonoNuevo: telefono,
      nombreCambio: actual.nombre !== nombre,
    })
  }

  revalidar(fraccionamientoId, domicilioId)
  return ok(conOmitido(omitido))
}

export async function eliminarResidenteEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  domicilioId: number,
): Promise<ActionResult> {
  const actual = await residenteActual(fraccionamientoId, id)
  if (!actual) return fail(MSG_RESIDENTE_NO_ENCONTRADO)
  // Antes de borrar (la FK pondría `residente_id` en null y su número parecería manual): borra su
  // número de acceso y encola el borrado en access-core. Service-role tras validar con RLS.
  await sincronizarTelefono({
    residenteId: id,
    domicilioId: actual.domicilio_id,
    fraccionamientoId: actual.fraccionamiento_id,
    telefonoAnterior: actual.telefono,
    telefonoNuevo: null,
  })
  // Con acceso a la app: misma limpieza que al quitar el acceso.
  const despues = actual.user_id ? await prepararEliminacionConAcceso(actual.user_id) : null

  const supabase = await createClient()
  const query = supabase.from('residentes').delete().eq('id', id)
  if (fraccionamientoId === null) {
    const { error } = await query
    if (error) throw new Error(error.message)
  } else {
    const { data, error } = await query.eq('fraccionamiento_id', fraccionamientoId).select('id')
    if (error) throw new Error(error.message)
    if ((data ?? []).length === 0) return fail(MSG_RESIDENTE_NO_ENCONTRADO)
  }
  if (despues) await despues()

  revalidar(fraccionamientoId, domicilioId)
  return ok(undefined)
}
