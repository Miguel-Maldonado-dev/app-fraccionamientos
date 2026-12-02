'use server'

import { fail, ok, type ActionResult } from '@/lib/action-result'
import { runSuperAdminAction } from '@/lib/auth/run-action'
import { TIPO_PAGO } from '@/lib/constants'
import { todayISO } from '@/lib/dates'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { crearTarjetaEn } from '@/features/accesos/mutaciones'
import { crearControlEn } from '@/features/controles/mutaciones'
import type { BotonGuardado } from '@/features/controles/schemas'
import { crearDomicilioEn } from '@/features/domicilios/mutaciones'
import { darAccesoAppEn } from '@/features/residentes/acceso-app'
import { msgTelefonoOmitido } from '@/features/fraccionamientos/limites'
import { crearResidenteConIdEn } from '@/features/residentes/mutaciones'
import { normalizarTelefono } from '@/features/residentes/telefono'
import { instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import { leerArchivo } from './archivo'
import { generarPassword } from './password'
import { leerTodo } from '@/lib/supabase/leer-todo'
import { construirSnapshot, telefonosConCuenta } from './snapshot'
import {
  claveControl,
  normalizarDireccion,
  TIPOS_CARGA,
  type DatosControl,
  type DatosDomicilio,
  type DatosTarjeta,
  type FilaPrevia,
  type Snapshot,
  type TipoCarga,
} from './tipos'
import { MSG_DOMICILIO_EXISTENTE, validar } from './validar'
import {
  MSG_BLOQUE_INVALIDO,
  MSG_CUENTA_SIN_CREDENCIAL,
  MSG_ERROR_FILA,
  MSG_FRACCIONAMIENTO_NO_ENCONTRADO,
  MSG_NOTA_CUENTA_EXISTENTE,
  MSG_SIN_ARCHIVO,
  MSG_TIPO_INVALIDO,
  PREFIJO_MISMA_CUENTA,
  TAMANO_BLOQUE,
  type Credencial,
  type ResultadoFila,
  type ResumenPrevia,
} from './ejecucion'

/*
 * Carga masiva desde la consola del super admin. Reutiliza las mutaciones de la consola (con el
 * `fraccionamientoId` explícito) y la vinculación de cuentas del alta manual. Nada se guarda entre
 * bloques: cada bloque vuelve a leer lo existente y reporta el resultado por fila.
 */

const tipoValido = (tipo: unknown): tipo is TipoCarga => TIPOS_CARGA.includes(tipo as TipoCarga)

async function existeFraccionamiento(supabase: Awaited<ReturnType<typeof createClient>>, id: number) {
  if (!Number.isInteger(id) || id <= 0) return false
  const { data, error } = await supabase.from('fraccionamientos').select('id').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return data !== null
}

export async function previsualizarCarga(
  fraccionamientoId: number,
  tipo: TipoCarga,
  form: FormData,
): Promise<ActionResult<{ filas: FilaPrevia[]; resumen: ResumenPrevia; crudas: Record<string, string>[] }>> {
  return runSuperAdminAction(async () => {
    if (!tipoValido(tipo)) return fail(MSG_TIPO_INVALIDO)
    const archivo = form.get('archivo')
    if (!(archivo instanceof File) || archivo.size === 0) return fail(MSG_SIN_ARCHIVO)

    const supabase = await createClient()
    if (!(await existeFraccionamiento(supabase, fraccionamientoId))) return fail(MSG_FRACCIONAMIENTO_NO_ENCONTRADO)

    const lectura = await leerArchivo(archivo.name, await archivo.arrayBuffer(), tipo)
    if (!lectura.ok) return fail(lectura.error)
    const telefonos =
      tipo === 'domicilios'
        ? lectura.filas.map((f) => normalizarTelefono(f.telefono ?? '')).filter((t) => t !== null)
        : []
    const snap = await construirSnapshot(supabase, fraccionamientoId, telefonos)

    const filas = validar(tipo, lectura.filas, snap, todayISO())
    const resumen: ResumenPrevia = { crear: 0, omitir: 0, error: 0 }
    for (const f of filas) resumen[f.estado]++
    return ok({ filas, resumen, crudas: lectura.filas })
  })
}

/** Copia de la fila cruda solo con valores de texto; null si no tiene esa forma. */
function soloTexto(fila: unknown): Record<string, string> | null {
  if (typeof fila !== 'object' || fila === null || Array.isArray(fila)) return null
  const salida: Record<string, string> = {}
  for (const [k, v] of Object.entries(fila)) {
    if (typeof v !== 'string') return null
    salida[k] = v
  }
  return salida
}

/** Estado de la ejecución de un bloque, compartido por las filas. */
type Contexto = {
  fid: number
  adminId: string
  snap: Snapshot
  /** teléfono → dirección de la fila del bloque que creó su cuenta */
  cuentasDelBloque: Map<string, string>
  escribio: boolean
}

export async function ejecutarBloque(
  fraccionamientoId: number,
  tipo: TipoCarga,
  crudas: Record<string, string>[],
): Promise<ActionResult<{ resultados: ResultadoFila[] }>> {
  return runSuperAdminAction(async (admin) => {
    if (!tipoValido(tipo)) return fail(MSG_TIPO_INVALIDO)
    if (!Array.isArray(crudas) || crudas.length === 0 || crudas.length > TAMANO_BLOQUE) return fail(MSG_BLOQUE_INVALIDO)
    // El cliente solo manda las filas crudas: estado y datos se vuelven a calcular aquí.
    const entrada = crudas.map(soloTexto)
    if (entrada.some((f) => f === null)) return fail(MSG_BLOQUE_INVALIDO)
    const crudasOk = entrada as Record<string, string>[]

    const supabase = await createClient()
    if (!(await existeFraccionamiento(supabase, fraccionamientoId))) return fail(MSG_FRACCIONAMIENTO_NO_ENCONTRADO)
    const telefonos =
      tipo === 'domicilios'
        ? crudasOk.map((f) => normalizarTelefono(f.telefono ?? '')).filter((t) => t !== null)
        : []
    const ctx: Contexto = {
      fid: fraccionamientoId,
      adminId: admin.id,
      snap: await construirSnapshot(supabase, fraccionamientoId, telefonos),
      cuentasDelBloque: new Map(),
      escribio: false,
    }

    // Se valida el bloque completo contra un snapshot nuevo: los duplicados dentro del bloque y contra lo ya creado.
    const filas = validar(tipo, crudasOk, ctx.snap, todayISO())
    const resultados: ResultadoFila[] = []
    for (const fila of filas) {
      const advertencias = [...(fila.advertencias ?? [])]
      if (fila.estado !== 'crear') {
        resultados.push({
          fila: fila.fila,
          estado: fila.estado === 'omitir' ? 'omitido' : 'error',
          ...(fila.motivo && { motivo: fila.motivo }),
          advertencias,
        })
        continue
      }
      if (tipo === 'domicilios') resultados.push(await ejecutarDomicilio(ctx, fila, advertencias))
      else if (tipo === 'tarjetas') resultados.push(await ejecutarTarjeta(ctx, fila, advertencias))
      else resultados.push(await ejecutarControl(ctx, fila, advertencias))
    }

    // Cada mutación encoló sin disparar: la cola se procesa una sola vez por bloque.
    if (ctx.escribio) {
      const inst = await instalacionDe(supabase, fraccionamientoId)
      if (inst) dispararSincronizacion(inst.fid)
    }
    return ok({ resultados })
  })
}

/** Las cuentas son únicas por teléfono; `darAccesoAppEn` no devuelve el `user_id`. */
async function marcarCambioPassword(telefono: string): Promise<void> {
  const { error: marcaError } = await createAdminClient()
    .from('cuentas_residente')
    .update({ debe_cambiar_password: true })
    .eq('telefono', telefono)
  if (marcaError) throw new Error(marcaError.message)
}

function error(fila: FilaPrevia, advertencias: string[], motivo: string, credencial?: Credencial): ResultadoFila {
  return { fila: fila.fila, estado: 'error', motivo, advertencias, ...(credencial && { credencial }) }
}

async function ejecutarDomicilio(ctx: Contexto, fila: FilaPrevia, advertencias: string[]): Promise<ResultadoFila> {
  const datos = fila.datos as DatosDomicilio
  const direccion = normalizarDireccion(datos.direccion ?? '')
  if (ctx.snap.direcciones.has(direccion)) {
    const avisos = advertencias.includes(MSG_DOMICILIO_EXISTENTE)
      ? advertencias
      : [...advertencias, MSG_DOMICILIO_EXISTENTE]
    return { fila: fila.fila, estado: 'omitido', motivo: 'Ya existe', advertencias: avisos }
  }
  if (datos.tipoCuotaId !== null && ![...ctx.snap.tiposCuota.values()].includes(datos.tipoCuotaId)) {
    return error(fila, advertencias, 'Tipo de cuota inexistente')
  }
  const telefono = datos.telefono ? normalizarTelefono(datos.telefono) : null
  if (datos.telefono && !telefono) return error(fila, advertencias, 'El teléfono debe tener 10 dígitos')
  if (telefono && !datos.residente) return error(fila, advertencias, 'El teléfono requiere el nombre del residente')

  let cuentaNueva = false
  try {
    const input = {
      direccion,
      fechaAlta: datos.fechaAlta,
      ...(datos.tipoCuotaId !== null && { conceptoId: datos.tipoCuotaId }),
      observaciones: datos.observaciones ?? '',
    }
    const dom = await crearDomicilioEn(ctx.fid, ctx.adminId, input, { disparar: false })
    if (!dom.ok) return error(fila, advertencias, dom.error)
    ctx.escribio = true
    ctx.snap.direcciones.set(direccion, dom.data.id)
    if (!datos.residente) return { fila: fila.fila, estado: 'creado', advertencias }

    const res = await crearResidenteConIdEn(ctx.fid, dom.data.id, { nombre: datos.residente, telefono: telefono ?? '' }, { disparar: false })
    if (!res.ok) return error(fila, advertencias, `Domicilio creado; no se pudo crear el residente: ${res.error}`)
    if (!telefono) return { fila: fila.fila, estado: 'creado', advertencias }

    const base = { direccion, residente: datos.residente, usuario: telefono }
    const primeraDelBloque = ctx.cuentasDelBloque.get(telefono)
    const existia = ctx.snap.telefonosConCuenta.has(telefono) || primeraDelBloque !== undefined
    const password = existia ? undefined : generarPassword()

    const acceso = await darAccesoAppEn(res.data, { telefono, password }, { disparar: false })
    if (!acceso.ok) {
      // ¿La cuenta se creó antes de fallar la vinculación? Su contraseña ya no se puede entregar.
      cuentaNueva = !existia && (await telefonosConCuenta(createAdminClient(), [telefono])).has(telefono)
      if (cuentaNueva) throw new Error(acceso.error)
      return error(fila, advertencias, `Domicilio y residente creados; sin acceso a la app: ${acceso.error}`)
    }
    ctx.snap.telefonosConCuenta.add(telefono)
    if (acceso.data.telefonoOmitido !== undefined) advertencias.push(msgTelefonoOmitido(acceso.data.telefonoOmitido))

    if (acceso.data.cuentaCreada && password) {
      cuentaNueva = true
      await marcarCambioPassword(telefono)
      ctx.cuentasDelBloque.set(telefono, direccion)
      return { fila: fila.fila, estado: 'creado', advertencias, credencial: { ...base, password } }
    }

    const misma =
      primeraDelBloque ??
      advertencias.find((a) => a.startsWith(PREFIJO_MISMA_CUENTA))?.slice(PREFIJO_MISMA_CUENTA.length)
    const nota = misma !== undefined ? `${PREFIJO_MISMA_CUENTA}${misma}` : MSG_NOTA_CUENTA_EXISTENTE
    return { fila: fila.fila, estado: 'creado', advertencias, credencial: { ...base, password: null, nota } }
  } catch (e) {
    console.error(`carga masiva: fila ${fila.fila}`, e)
    if (!cuentaNueva) return error(fila, advertencias, MSG_ERROR_FILA)
    const usuario = telefono ?? ''
    // La cuenta la creó la carga con una contraseña que nadie conoce: aunque falle la fila, debe quedar marcada.
    await marcarCambioPassword(usuario).catch((err: unknown) =>
      console.error(`carga masiva: no se pudo marcar la cuenta ${usuario}`, err),
    )
    ctx.cuentasDelBloque.set(usuario, direccion)
    return error(fila, advertencias, MSG_CUENTA_SIN_CREDENCIAL, {
      direccion,
      residente: datos.residente ?? '',
      usuario,
      password: null,
    })
  }
}

async function ejecutarTarjeta(ctx: Contexto, fila: FilaPrevia, advertencias: string[]): Promise<ResultadoFila> {
  const datos = fila.datos as DatosTarjeta
  const domicilioId = ctx.snap.direcciones.get(normalizarDireccion(datos.direccion ?? ''))
  if (domicilioId === undefined) return error(fila, advertencias, 'El domicilio no existe')
  const numero = /^\d{1,10}$/.test(datos.numero ?? '') ? String(Number(datos.numero)) : (datos.numero ?? '')
  if (ctx.snap.tarjetas.has(numero)) {
    return { fila: fila.fila, estado: 'omitido', motivo: 'La tarjeta ya existe', advertencias }
  }
  try {
    const input = { numero, descripcion: datos.descripcion ?? '' }
    const r = await crearTarjetaEn(ctx.fid, domicilioId, input, { disparar: false })
    if (!r.ok) return error(fila, advertencias, r.error)
    ctx.escribio = true
    ctx.snap.tarjetas.add(numero)
    return { fila: fila.fila, estado: 'creado', advertencias }
  } catch (e) {
    console.error(`carga masiva: fila ${fila.fila}`, e)
    return error(fila, advertencias, MSG_ERROR_FILA)
  }
}

async function ejecutarControl(ctx: Contexto, fila: FilaPrevia, advertencias: string[]): Promise<ResultadoFila> {
  const datos = fila.datos as DatosControl
  const domicilioId = ctx.snap.direcciones.get(normalizarDireccion(datos.direccion ?? ''))
  if (domicilioId === undefined) return error(fila, advertencias, 'El domicilio no existe')
  const botones = Array.isArray(datos.botones) ? datos.botones : []
  const clave = claveControl(botones.map((b) => Number(b.rf_code)))
  const existentes = ctx.snap.controles.get(domicilioId) ?? []
  if (existentes.includes(clave)) {
    return { fila: fila.fila, estado: 'omitido', motivo: 'El control ya existe en el domicilio', advertencias }
  }
  try {
    const r = await crearControlEn(
      ctx.fid,
      domicilioId,
      {
        descripcion: datos.descripcion ?? '',
        botones: botones.map((b) => ({ boton: b.boton, rfCode: String(b.rf_code) })),
      },
      { disparar: false },
    )
    if (!r.ok) return error(fila, advertencias, r.error)
    ctx.escribio = true
    ctx.snap.controles.set(domicilioId, [...existentes, clave])
    return { fila: fila.fila, estado: 'creado', advertencias }
  } catch (e) {
    console.error(`carga masiva: fila ${fila.fila}`, e)
    return error(fila, advertencias, MSG_ERROR_FILA)
  }
}

/** Filas con los encabezados canónicos de la plantilla (`ENCABEZADOS[tipo]`), listas para exportar. */
export async function datosExportacion(
  fraccionamientoId: number,
  tipo: TipoCarga,
): Promise<ActionResult<{ filas: Record<string, string>[] }>> {
  return runSuperAdminAction<{ filas: Record<string, string>[] }>(async () => {
    if (!tipoValido(tipo)) return fail(MSG_TIPO_INVALIDO)
    const supabase = await createClient()
    if (!(await existeFraccionamiento(supabase, fraccionamientoId))) return fail(MSG_FRACCIONAMIENTO_NO_ENCONTRADO)
    const fid = fraccionamientoId

    const domicilios = await leerTodo((a, b) =>
      supabase
        .from('domicilios')
        .select('id, direccion, fecha_alta, observaciones')
        .eq('fraccionamiento_id', fid)
        .order('direccion')
        .order('id')
        .range(a, b),
    )
    const direccionDe = new Map(domicilios.map((d) => [d.id, d.direccion]))

    if (tipo === 'domicilios') {
      const [principales, asignaciones, tipos] = await Promise.all([
        leerTodo((a, b) =>
          supabase
            .from('residentes')
            .select('domicilio_id, nombre, telefono')
            .eq('fraccionamiento_id', fid)
            .eq('es_principal', true)
            .order('id')
            .range(a, b),
        ),
        leerTodo((a, b) =>
          supabase
            .from('domicilio_concepto')
            .select('domicilio_id, concepto_id')
            .eq('fraccionamiento_id', fid)
            .order('id')
            .range(a, b),
        ),
        leerTodo((a, b) =>
          supabase
            .from('conceptos_pago')
            .select('id, nombre')
            .eq('fraccionamiento_id', fid)
            .eq('tipo_pago_id', TIPO_PAGO.RECURRENTE)
            .order('id')
            .range(a, b),
        ),
      ])
      const principal = new Map<number, { nombre: string; telefono: string | null }>()
      for (const r of principales) if (!principal.has(r.domicilio_id)) principal.set(r.domicilio_id, r)
      const nombreTipo = new Map(tipos.map((t) => [t.id, t.nombre]))
      const tipoDe = new Map(asignaciones.map((a) => [a.domicilio_id, nombreTipo.get(a.concepto_id) ?? '']))
      return ok({
        filas: domicilios.map((d) => ({
          direccion: d.direccion,
          residente: principal.get(d.id)?.nombre ?? '',
          telefono: principal.get(d.id)?.telefono ?? '',
          tipo_cuota: tipoDe.get(d.id) ?? '',
          fecha_alta: d.fecha_alta ?? '',
          observaciones: d.observaciones ?? '',
        })),
      })
    }

    if (tipo === 'tarjetas') {
      const tarjetas = await leerTodo((a, b) =>
        supabase
          .from('tarjetas_acceso')
          .select('domicilio_id, numero, descripcion')
          .eq('fraccionamiento_id', fid)
          .order('id')
          .range(a, b),
      )
      return ok({
        filas: tarjetas.map((t) => ({
          direccion: direccionDe.get(t.domicilio_id) ?? '',
          tarjeta: t.numero,
          descripcion: t.descripcion ?? '',
        })),
      })
    }

    const controles = await leerTodo((a, b) =>
      supabase
        .from('controles_acceso')
        .select('domicilio_id, botones, descripcion')
        .eq('fraccionamiento_id', fid)
        .order('id')
        .range(a, b),
    )
    return ok({
      filas: controles.map((c) => {
        const botones = (c.botones ?? []) as unknown as BotonGuardado[]
        const codigo = (i: number) => {
          const b = botones.find((x) => x.boton === i)
          return b ? String(b.rf_code) : ''
        }
        return {
          direccion: direccionDe.get(c.domicilio_id) ?? '',
          boton1: codigo(0),
          boton2: codigo(1),
          boton3: codigo(2),
          boton4: codigo(3),
          descripcion: c.descripcion ?? '',
        }
      }),
    })
  })
}
