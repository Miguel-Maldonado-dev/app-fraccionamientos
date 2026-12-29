import { eliminarCuentaSiSinDomicilios } from '@/features/residentes/cuentas'
import { mensajeTopeDomicilios } from '@/features/fraccionamientos/limites'
import { registrarTelefonosDomicilio } from '@/features/residentes/telefono-acceso'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { fail, ok, type ActionResult } from '@/lib/action-result'
import { createClient } from '@/lib/supabase/server'
import type { TablesInsert } from '@/lib/supabase/types'
import { encolar, instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import type { TareaNueva } from '@/features/sincronizacion/tipos'
import {
  MSG_CUENTA_SERVICIO_DUPLICADA,
  MSG_DOMICILIO_CON_PAGOS,
  MSG_DOMICILIO_DUPLICADO, MSG_DOMICILIO_NO_ENCONTRADO,
  MSG_SOLO_CUENTAS_SERVICIO,
} from './messages'
import { getDomicilioConcepto } from './queries'
import {
  cuentaServicioSchema,
  domicilioSchema,
  perfilServicioSchema,
  type CuentaServicioInput,
  type DomicilioInput,
} from './schemas'
import { todayISO } from '@/lib/dates'

/*
 * Lógica de escritura compartida por las acciones del fraccionamiento (`./actions`) y las de la
 * consola del super admin. No es un archivo `'use server'`: estas funciones no verifican rol y no
 * deben quedar expuestas como Server Actions; cada acción las envuelve con su verificación.
 *
 * `fraccionamientoId` es `null` para el fraccionamiento (RLS ya limita al suyo) y el id explícito
 * para la consola, cuyo `fraccionamiento_actual()` es nulo: entonces se filtra por él y se incluye
 * al insertar.
 */
type Fraccionamiento = number | null

/** Datos del titular `domicilio` en access-core: el trabajador los manda tal cual en crear y actualizar. */
function cargaTitular(direccion: string, observaciones: string | null) {
  return { kind: 'domicilio', name: direccion, address: direccion, notes: observaciones ?? '' }
}

function revalidar(fraccionamientoId: Fraccionamiento, domicilioId?: number) {
  if (fraccionamientoId === null) {
    revalidatePath('/domicilios')
    if (domicilioId !== undefined) revalidatePath(`/domicilios/${domicilioId}`)
    return
  }
  revalidatePath(`/admin/fraccionamientos/${fraccionamientoId}`)
  if (domicilioId !== undefined) revalidatePath(`/admin/fraccionamientos/${fraccionamientoId}/domicilios/${domicilioId}`)
}

/** `disparar: false` encola sin disparar la sincronización (la carga masiva la dispara una vez por bloque). */
export type OpcionesCrear = { disparar?: boolean }

export async function crearDomicilioEn(
  fraccionamientoId: Fraccionamiento,
  createdBy: string,
  input: DomicilioInput,
  { disparar = true }: OpcionesCrear = {},
): Promise<ActionResult<{ id: number }>> {
  const parsed = domicilioSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)
  const { direccion, fechaAlta, conceptoId, observaciones } = parsed.data

  const supabase = await createClient()
  // `domicilios_info` no expone `fraccionamiento_id`: la consola busca el duplicado en la tabla.
  const { data: existentes, error: dupError } =
    fraccionamientoId === null
      ? await supabase.from('domicilios_info').select('id').eq('direccion', direccion).limit(1)
      : await supabase
          .from('domicilios')
          .select('id')
          .eq('direccion', direccion)
          .eq('fraccionamiento_id', fraccionamientoId)
          .limit(1)
  if (dupError) throw new Error(dupError.message)
  if (existentes && existentes.length > 0) return fail(MSG_DOMICILIO_DUPLICADO)

  const fila: TablesInsert<'domicilios'> = {
    direccion,
    fecha_alta: fechaAlta,
    observaciones: observaciones || null,
    created_by: createdBy,
  }
  if (fraccionamientoId !== null) fila.fraccionamiento_id = fraccionamientoId
  const { data: creado, error } = await supabase
    .from('domicilios')
    .insert(fila)
    .select('id')
    .single()
  if (error) {
    // Tope de domicilios del fraccionamiento (trigger): el mensaje llega tal cual al usuario.
    const tope = mensajeTopeDomicilios(error)
    if (tope) return fail(tope)
    throw new Error(error.message)
  }

  if (conceptoId !== undefined) {
    const concepto: TablesInsert<'domicilio_concepto'> = { domicilio_id: creado.id, concepto_id: conceptoId }
    if (fraccionamientoId !== null) concepto.fraccionamiento_id = fraccionamientoId
    const { error: conceptoError } = await supabase
      .from('domicilio_concepto')
      .insert(concepto)
    if (conceptoError) throw new Error(conceptoError.message)
  }

  // El domicilio debe existir antes de encolar (la política valida la fila). Si encolar falla, el
  // domicilio queda sin tareas: volver a guardar la instalación en la consola lo encola (es repetible).
  const inst = await instalacionDe(supabase, fraccionamientoId)
  if (inst) {
    const base = { fraccionamientoId: inst.fid, domicilioId: creado.id, entidad: 'domicilio' } as const
    await encolar(supabase, [
      {
        ...base,
        entidadId: creado.id,
        operacion: 'crear',
        carga: cargaTitular(direccion, observaciones || null),
      },
      { ...base, entidadId: null, operacion: 'asignar' },
    ])
    if (disparar) dispararSincronizacion(inst.fid)
  }

  revalidar(fraccionamientoId)
  return ok({ id: creado.id })
}

/**
 * Cuenta de servicio: un domicilio marcado `es_servicio` con el perfil de acceso de su panel, sin
 * tipo de cuota (no entra en cobranza). El nombre va en `direccion`; el alta es hoy.
 */
export async function crearCuentaServicioEn(
  fraccionamientoId: Fraccionamiento,
  createdBy: string,
  input: CuentaServicioInput,
): Promise<ActionResult<{ id: number }>> {
  const parsed = cuentaServicioSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)
  const { nombre, perfilId, perfilNombre } = parsed.data

  const supabase = await createClient()
  const { data: existentes, error: dupError } =
    fraccionamientoId === null
      ? await supabase.from('domicilios_info').select('id').eq('direccion', nombre).limit(1)
      : await supabase
          .from('domicilios')
          .select('id')
          .eq('direccion', nombre)
          .eq('fraccionamiento_id', fraccionamientoId)
          .limit(1)
  if (dupError) throw new Error(dupError.message)
  if (existentes && existentes.length > 0) return fail(MSG_CUENTA_SERVICIO_DUPLICADA)

  const fila: TablesInsert<'domicilios'> = {
    direccion: nombre,
    fecha_alta: todayISO(),
    es_servicio: true,
    perfil_servicio_id: perfilId,
    perfil_servicio_nombre: perfilNombre,
    created_by: createdBy,
  }
  if (fraccionamientoId !== null) fila.fraccionamiento_id = fraccionamientoId
  const { data: creado, error } = await supabase.from('domicilios').insert(fila).select('id').single()
  if (error) throw new Error(error.message)

  const inst = await instalacionDe(supabase, fraccionamientoId)
  if (inst) {
    const base = { fraccionamientoId: inst.fid, domicilioId: creado.id, entidad: 'domicilio' } as const
    await encolar(supabase, [
      { ...base, entidadId: creado.id, operacion: 'crear', carga: cargaTitular(nombre, null) },
      { ...base, entidadId: null, operacion: 'asignar' },
    ])
    dispararSincronizacion(inst.fid)
  }

  revalidar(fraccionamientoId)
  return ok({ id: creado.id })
}

/**
 * Con `conceptoId` presente el fraccionamiento también asigna el tipo de cuota. La consola nunca lo
 * cambia (el super admin no puede actualizar `domicilio_concepto`): con un id se ignora.
 */
export async function actualizarDomicilioEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  input: DomicilioInput,
): Promise<ActionResult> {
  const parsed = domicilioSchema.safeParse(input)
  if (!parsed.success) return fail(parsed.error.issues[0].message)
  const { direccion, fechaAlta, conceptoId, observaciones } = parsed.data

  const supabase = await createClient()
  let lectura = supabase.from('domicilios').select('direccion, observaciones, fraccionamiento_id').eq('id', id)
  if (fraccionamientoId !== null) lectura = lectura.eq('fraccionamiento_id', fraccionamientoId)
  const { data: actual, error: errActual } = await lectura.maybeSingle()
  if (errActual) throw new Error(errActual.message)
  if (!actual) return fail(MSG_DOMICILIO_NO_ENCONTRADO)

  // La consola nunca cambia el tipo de cuota.
  const cambiaTipo = fraccionamientoId === null && conceptoId !== undefined
  const existente = cambiaTipo ? await getDomicilioConcepto(supabase, id) : null
  const tipoCambio = cambiaTipo && existente?.concepto_id !== conceptoId
  const notas = observaciones || null
  const datosCambio = actual.direccion !== direccion || (actual.observaciones ?? null) !== notas

  // Se encola ANTES de escribir: si la escritura falla, un reintento ya no vería el cambio, pero la
  // tarea ya está en la cola (el trabajador lee los datos al procesar).
  let fidSync: number | null = null
  if (datosCambio || tipoCambio) {
    const inst = await instalacionDe(supabase, fraccionamientoId)
    if (inst) {
      const base = { fraccionamientoId: inst.fid, domicilioId: id, entidad: 'domicilio' } as const
      const tareas: TareaNueva[] = []
      if (datosCambio) {
        tareas.push({ ...base, entidadId: id, operacion: 'actualizar', carga: cargaTitular(direccion, notas) })
      }
      if (tipoCambio) {
        tareas.push({ ...base, entidadId: null, operacion: 'reconciliar' }, { ...base, entidadId: null, operacion: 'asignar' })
      }
      await encolar(supabase, tareas)
      fidSync = inst.fid
    }
  }

  const datos = { direccion, fecha_alta: fechaAlta, observaciones: notas }
  if (fraccionamientoId === null) {
    const { error } = await supabase.from('domicilios').update(datos).eq('id', id)
    if (error) throw new Error(error.message)
  } else {
    const { data, error } = await supabase
      .from('domicilios')
      .update(datos)
      .eq('id', id)
      .eq('fraccionamiento_id', fraccionamientoId)
      .select('id')
    if (error) throw new Error(error.message)
    if ((data ?? []).length === 0) return fail(MSG_DOMICILIO_NO_ENCONTRADO)
  }

  if (tipoCambio) {
    const { error: conceptoError } = existente
      ? await supabase.from('domicilio_concepto').update({ concepto_id: conceptoId }).eq('id', existente.id)
      : await supabase.from('domicilio_concepto').insert({ domicilio_id: id, concepto_id: conceptoId })
    if (conceptoError) throw new Error(conceptoError.message)
    // Con el tipo nuevo puede habilitarse `telefono`: se registran los números de los residentes que faltan
    // (la sincronización se dispara abajo, una sola vez).
    await registrarTelefonosDomicilio(
      createAdminClient(),
      { domicilioId: id, fraccionamientoId: actual.fraccionamiento_id },
      { disparar: false },
    )
  }

  if (fidSync !== null) dispararSincronizacion(fidSync)
  revalidar(fraccionamientoId, id)
  return ok(undefined)
}

/**
 * Cambia el perfil de acceso de una cuenta de servicio. Si el perfil cambia, encola `reconciliar` y
 * `asignar` antes de escribir, igual que el cambio de tipo de cuota de un domicilio (`actualizarDomicilioEn`):
 * el trabajador lee `perfil_deseado` (que para la cuenta es `perfil_servicio_id`) al procesar. Los medios no
 * dependen del perfil (salen del catálogo del fraccionamiento), así que no hay números que registrar.
 */
export async function cambiarPerfilServicioEn(
  fraccionamientoId: Fraccionamiento,
  id: number,
  perfilId: string,
  perfilNombre: string,
): Promise<ActionResult> {
  const parsed = perfilServicioSchema.safeParse({ perfilId, perfilNombre })
  if (!parsed.success) return fail(parsed.error.issues[0].message)

  const supabase = await createClient()
  let lectura = supabase.from('domicilios').select('es_servicio, perfil_servicio_id').eq('id', id)
  if (fraccionamientoId !== null) lectura = lectura.eq('fraccionamiento_id', fraccionamientoId)
  const { data: actual, error: errActual } = await lectura.maybeSingle()
  if (errActual) throw new Error(errActual.message)
  if (!actual) return fail(MSG_DOMICILIO_NO_ENCONTRADO)
  if (!actual.es_servicio) return fail(MSG_SOLO_CUENTAS_SERVICIO)

  let fidSync: number | null = null
  if (actual.perfil_servicio_id !== parsed.data.perfilId) {
    const inst = await instalacionDe(supabase, fraccionamientoId)
    if (inst) {
      const base = { fraccionamientoId: inst.fid, domicilioId: id, entidad: 'domicilio' } as const
      await encolar(supabase, [
        { ...base, entidadId: null, operacion: 'reconciliar' },
        { ...base, entidadId: null, operacion: 'asignar' },
      ])
      fidSync = inst.fid
    }
  }

  let escritura = supabase
    .from('domicilios')
    .update({ perfil_servicio_id: parsed.data.perfilId, perfil_servicio_nombre: parsed.data.perfilNombre })
    .eq('id', id)
    .eq('es_servicio', true)
  if (fraccionamientoId !== null) escritura = escritura.eq('fraccionamiento_id', fraccionamientoId)
  const { data, error } = await escritura.select('id')
  if (error) throw new Error(error.message)
  if ((data ?? []).length === 0) return fail(MSG_DOMICILIO_NO_ENCONTRADO)

  if (fidSync !== null) dispararSincronizacion(fidSync)
  revalidar(fraccionamientoId, id)
  return ok(undefined)
}

/**
 * Borra el domicilio y, en cascada, sus residentes, tipo de cuota, medios de acceso y cuotas. Con pagos no
 * se puede. La RPC `eliminar_domicilio` encola `domicilio borrar` (con el id del titular en la carga, si hay
 * titular e instalación) y borra en la misma transacción; devuelve si encoló. La consola pasa su
 * fraccionamiento: si el domicilio es de otro, la RPC responde como si no existiera.
 */
export async function eliminarDomicilioEn(fraccionamientoId: Fraccionamiento, id: number): Promise<ActionResult> {
  const supabase = await createClient()
  // Cuentas de la app de sus residentes: se leen antes de borrar (los residentes se van en cascada).
  const { data: conCuenta, error: errCuentas } = await supabase
    .from('residentes')
    .select('user_id')
    .eq('domicilio_id', id)
    .not('user_id', 'is', null)
  if (errCuentas) throw new Error(errCuentas.message)
  const args =
    fraccionamientoId === null
      ? { p_domicilio_id: id }
      : { p_domicilio_id: id, p_fraccionamiento_id: fraccionamientoId }
  const { data: encolada, error } = await supabase.rpc('eliminar_domicilio', args)
  if (error) {
    if (error.code === 'P0001' || error.code === '23503') return fail(MSG_DOMICILIO_CON_PAGOS)
    if (error.code === '42501' || error.code === 'P0002') return fail(MSG_DOMICILIO_NO_ENCONTRADO)
    throw new Error(error.message)
  }

  if (encolada) {
    const inst = await instalacionDe(supabase, fraccionamientoId)
    if (inst) dispararSincronizacion(inst.fid)
  }

  // Quien solo tenía acceso a este domicilio se queda sin cuenta: se borra su usuario de Auth. Un fallo
  // aquí no deshace el borrado del domicilio (ya ocurrió); se registra para revisarlo.
  const usuarios = [...new Set((conCuenta ?? []).map((r) => r.user_id as string))]
  if (usuarios.length > 0) {
    const admin = createAdminClient()
    for (const userId of usuarios) {
      await eliminarCuentaSiSinDomicilios(admin, userId).catch((e) =>
        console.error(`eliminarDomicilio: no se pudo borrar la cuenta ${userId}`, e),
      )
    }
  }
  revalidar(fraccionamientoId)
  return ok(undefined)
}
