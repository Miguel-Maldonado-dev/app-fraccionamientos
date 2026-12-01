import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type * as AccessCore from '@/lib/access-core'
import { AccessCoreError } from '@/lib/access-core'
import type { BotonCuerpo, Control, LoteElemento, LoteResultado } from '@/lib/access-core'
import type { Database, Json } from '@/lib/supabase/database.types'
import type { Tarea } from './tipos'

export type Contexto = {
  admin: SupabaseClient<Database>
  instalacionId: string
  api: typeof AccessCore
}

export type Resultado = { ok: true } | { ok: false; error: AccessCoreError | Error }

export const MSG_NO_SOPORTADA = 'Operación no soportada'
export const MSG_SIN_SALIDAS = 'Ningún botón tiene salida configurada'
export const MSG_SIN_TITULAR = 'El domicilio aún no está sincronizado'
export const MSG_PERFIL_INEXISTENTE = 'El permiso configurado ya no existe en access-core'

type BotonLocal = { boton: number; rf_code: number; boton_id: string | null }
type Carga = Record<string, unknown>
type Operacion = (ctx: Contexto, tarea: Tarea) => Promise<void>

/** Ejecuta la tarea contra access-core y guarda los ids externos. Nunca lanza. */
export async function ejecutar(ctx: Contexto, tarea: Tarea): Promise<Resultado> {
  const op = OPERACIONES[`${tarea.entidad}:${tarea.operacion}`]
  if (!op) return { ok: false, error: new Error(MSG_NO_SOPORTADA) }
  try {
    await op(ctx, tarea)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e : new Error(String(e)) }
  }
}

// ---------------------------------------------------------------------------
// Lecturas y escrituras locales

function revisar<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

const carga = (tarea: Tarea) => (tarea.carga ?? {}) as Carga

function domicilioId(tarea: Tarea): number {
  if (tarea.domicilio_id == null) throw new Error('La tarea no tiene domicilio')
  return tarea.domicilio_id
}

async function titularDe(ctx: Contexto, tarea: Tarea): Promise<string> {
  const dom = revisar(
    await ctx.admin.from('domicilios').select('titular_id').eq('id', domicilioId(tarea)).maybeSingle(),
  )
  if (!dom?.titular_id) throw new Error(MSG_SIN_TITULAR)
  return dom.titular_id
}

async function mediosPermitidos(ctx: Contexto, tarea: Tarea): Promise<string[]> {
  const dc = revisar(
    await ctx.admin.from('domicilio_concepto').select('concepto_id').eq('domicilio_id', domicilioId(tarea)).maybeSingle(),
  )
  if (!dc) return []
  const cpa = revisar(
    await ctx.admin.from('concepto_pago_acceso').select('medios').eq('concepto_pago_id', dc.concepto_id).maybeSingle(),
  )
  return cpa?.medios ?? []
}

async function salidasDeBotones(ctx: Contexto, tarea: Tarea): Promise<Map<number, { panel_id: string; salida: number }>> {
  const filas = revisar(
    await ctx.admin
      .from('fraccionamiento_botones')
      .select('boton, panel_id, salida')
      .eq('fraccionamiento_id', tarea.fraccionamiento_id),
  )
  return new Map((filas ?? []).map((f) => [f.boton, f]))
}

/** Titular y perfil de vigilancia del fraccionamiento (ambos o ninguno). */
export async function vigilanciaDe(
  ctx: Contexto,
  fraccionamientoId: number,
): Promise<{ titular: string; perfil: string } | null> {
  const f = revisar(
    await ctx.admin
      .from('fraccionamientos')
      .select('titular_vigilancia_id, perfil_vigilancia_id')
      .eq('id', fraccionamientoId)
      .maybeSingle(),
  )
  if (!f?.titular_vigilancia_id || !f.perfil_vigilancia_id) return null
  return { titular: f.titular_vigilancia_id, perfil: f.perfil_vigilancia_id }
}

/**
 * Lista final de un perfil sin perder al titular de vigilancia: si el perfil es el de vigilancia, lo conserva
 * (una lectura vieja de perfiles no lo debe quitar).
 */
export function conVigilancia(
  perfilId: string,
  lista: string[],
  vigilancia: { titular: string; perfil: string } | null,
): string[] {
  if (!vigilancia || perfilId !== vigilancia.perfil || lista.includes(vigilancia.titular)) return lista
  return [...lista, vigilancia.titular]
}

// ---------------------------------------------------------------------------
// Domicilio (titular `kind: 'domicilio'`)

function cuerpoTitular(tarea: Tarea) {
  const c = carga(tarea)
  return { name: String(c.name ?? ''), address: String(c.address ?? ''), notes: String(c.notes ?? '') }
}

/** Veces que `asignar` reaplica si el permiso deseado cambió mientras se procesaba (p. ej. ajuste puesto y quitado). */
const MAX_REAPLICAR = 3

/**
 * Agrega el titular al perfil deseado y lo quita de los demás, con un PUT por perfil tocado. Al terminar vuelve
 * a leer el deseado: si cambió mientras se trabajaba (un ajuste manual puesto y quitado rápido no encola otra
 * tarea porque el asignado aún no cambiaba), lo aplica de nuevo para no dejar en access-core un permiso viejo.
 */
const domicilioAsignar: Operacion = async (ctx, tarea) => {
  const id = domicilioId(tarea)
  const titular = await titularDe(ctx, tarea)
  const leerDeseado = async () => revisar(await ctx.admin.rpc('perfil_deseado', { p_domicilio_id: id })) ?? null
  let deseado = await leerDeseado()
  const vigilancia = await vigilanciaDe(ctx, tarea.fraccionamiento_id)
  for (let intento = 1; ; intento++) {
    const perfiles = await ctx.api.listarPerfiles(ctx.instalacionId)
    // Error simple (no AccessCoreError): no se reintenta. Se revisa antes de tocar ningún perfil.
    if (deseado != null && !perfiles.some((p) => p.id === deseado)) throw new Error(MSG_PERFIL_INEXISTENTE)
    const sufijo = intento === 1 ? '' : `:r${intento}`
    for (const p of perfiles) {
      const loTiene = p.holder_ids.includes(titular)
      if (p.id === deseado && !loTiene) {
        const final = conVigilancia(p.id, [...p.holder_ids, titular], vigilancia)
        await ctx.api.asignarTitulares(ctx.instalacionId, p.id, final, `${tarea.id}:${p.id}${sufijo}`)
      } else if (p.id !== deseado && loTiene) {
        const resto = conVigilancia(p.id, p.holder_ids.filter((h) => h !== titular), vigilancia)
        await ctx.api.asignarTitulares(ctx.instalacionId, p.id, resto, `${tarea.id}:${p.id}${sufijo}`)
      }
    }
    revisar(await ctx.admin.from('domicilios').update({ perfil_asignado_id: deseado }).eq('id', id))
    const actual = await leerDeseado()
    if (actual === deseado || intento >= MAX_REAPLICAR) return
    deseado = actual
  }
}

/**
 * Crea en access-core las tarjetas, controles y PIN que falten para los medios que permite el tipo de cuota.
 * Nunca borra ni quita nada: un medio no permitido solo se oculta en la app; el acceso lo gobiernan los
 * perfiles de permisos que el usuario asigna manualmente.
 */
const domicilioReconciliar: Operacion = async (ctx, tarea) => {
  const id = domicilioId(tarea)
  const titular = await titularDe(ctx, tarea)
  const medios = await mediosPermitidos(ctx, tarea)

  if (medios.includes('tarjeta')) {
    const tarjetas = revisar(await ctx.admin.from('tarjetas_acceso').select('*').eq('domicilio_id', id)) ?? []
    for (const t of tarjetas) {
      if (!t.tarjeta_id) await crearTarjetaRemota(ctx, titular, t, `${tarea.id}:tarjeta:${t.id}:crear`)
    }
  }

  if (medios.includes('control')) {
    const controles = revisar(await ctx.admin.from('controles_acceso').select('*').eq('domicilio_id', id)) ?? []
    for (const c of controles) {
      if (!c.control_id) await crearControlRemoto(ctx, tarea, titular, c, `${tarea.id}:control:${c.id}:crear`)
    }
  }

  // Fijar el mismo PIN es idempotente en access-core: no hace falta leer `has_pin`.
  if (medios.includes('pin')) {
    const pin = revisar(await ctx.admin.from('pines_acceso').select('pin').eq('domicilio_id', id).maybeSingle())
    if (pin) await ctx.api.fijarPin(ctx.instalacionId, titular, pin.pin)
  }

  // Teléfonos al final: un 409 (número duplicado) no aborta los demás; la fila queda sin `telefono_id` y la
  // tarea termina en error final con el mensaje de access-core. Otros errores se propagan como siempre.
  if (medios.includes('telefono')) {
    const telefonos = revisar(await ctx.admin.from('telefonos_acceso').select('*').eq('domicilio_id', id)) ?? []
    let conflicto: AccessCoreError | null = null
    for (const t of telefonos) {
      if (t.telefono_id) continue
      try {
        await crearTelefonoRemoto(ctx, titular, t, `${tarea.id}:telefono:${t.id}:crear`)
      } catch (e) {
        if (!(e instanceof AccessCoreError && e.status === 409)) throw e
        conflicto ??= e
      }
    }
    if (conflicto) throw conflicto
  }
}

// ---------------------------------------------------------------------------
// Tarjetas

async function leerTarjeta(ctx: Contexto, tarea: Tarea) {
  return revisar(await ctx.admin.from('tarjetas_acceso').select('*').eq('id', tarea.entidad_id ?? -1).maybeSingle())
}

type FilaTarjeta = Database['public']['Tables']['tarjetas_acceso']['Row']

/**
 * Crea la tarjeta en access-core y guarda su id. Si la fila local se borró mientras tanto (el update no
 * toca filas), el `borrar` encolado no conocía el id externo: se borra la tarjeta remota aquí, con una
 * llave de idempotencia distinta (`:compensar`), para no dejarla huérfana.
 */
async function crearTarjetaRemota(ctx: Contexto, titular: string, t: FilaTarjeta, clave: string) {
  const creada = await ctx.api.crearTarjeta(
    ctx.instalacionId,
    { card_code: Number(t.numero), holder_id: titular, description: t.descripcion ?? '' },
    clave,
  )
  await guardarTarjeta(ctx, t.id, creada.id, clave)
}

/** Guarda el `tarjeta_id`; si la fila ya no existe, borra la tarjeta remota (`:compensar`). */
async function guardarTarjeta(ctx: Contexto, filaId: number, externo: string, clave: string) {
  const filas = revisar(
    await ctx.admin.from('tarjetas_acceso').update({ tarjeta_id: externo }).eq('id', filaId).select('id'),
  )
  if ((filas ?? []).length === 0) await ctx.api.borrarTarjeta(ctx.instalacionId, externo, `${clave}:compensar`)
}

// ---------------------------------------------------------------------------
// Teléfonos (`description` = nombre del residente, '' si la fila es manual)

type FilaTelefono = Database['public']['Tables']['telefonos_acceso']['Row']

async function leerTelefono(ctx: Contexto, tarea: Tarea) {
  return revisar(await ctx.admin.from('telefonos_acceso').select('*').eq('id', tarea.entidad_id ?? -1).maybeSingle())
}

async function cuerpoTelefono(ctx: Contexto, titular: string, t: FilaTelefono) {
  let nombre = ''
  if (t.residente_id != null) {
    const r = revisar(await ctx.admin.from('residentes').select('nombre').eq('id', t.residente_id).maybeSingle())
    nombre = r?.nombre ?? ''
  }
  return { number: t.telefono, holder_id: titular, description: nombre }
}

async function crearTelefonoRemoto(ctx: Contexto, titular: string, t: FilaTelefono, clave: string) {
  const creado = await ctx.api.crearTelefono(ctx.instalacionId, await cuerpoTelefono(ctx, titular, t), clave)
  await guardarTelefono(ctx, t.id, creado.id, clave)
}

/** Guarda el `telefono_id`; si la fila ya no existe, borra el teléfono remoto (`:compensar`). */
async function guardarTelefono(ctx: Contexto, filaId: number, externo: string, clave: string) {
  const filas = revisar(
    await ctx.admin.from('telefonos_acceso').update({ telefono_id: externo }).eq('id', filaId).select('id'),
  )
  if ((filas ?? []).length === 0) await ctx.api.borrarTelefono(ctx.instalacionId, externo, `${clave}:compensar`)
}

// ---------------------------------------------------------------------------
// Controles

type FilaControl = Database['public']['Tables']['controles_acceso']['Row']

/** Botones con salida configurada en el fraccionamiento; los demás se omiten. */
async function botonesCuerpo(ctx: Contexto, tarea: Tarea, botones: BotonLocal[]): Promise<BotonCuerpo[]> {
  const salidas = await salidasDeBotones(ctx, tarea)
  const cuerpo = botones.flatMap((b) => {
    const s = salidas.get(b.boton)
    return s ? [{ id: b.boton_id ?? null, button: b.boton, rf_code: b.rf_code, outputs: { [s.panel_id]: s.salida } }] : []
  })
  if (cuerpo.length === 0) throw new Error(MSG_SIN_SALIDAS)
  return cuerpo
}

/** Guarda el id externo y los `boton_id`; devuelve cuántas filas actualizó (0 si la fila ya no existe). */
async function guardarControl(ctx: Contexto, fila: Pick<FilaControl, 'id'>, botones: BotonLocal[], remoto: Control): Promise<number> {
  const ids = new Map(remoto.buttons.map((b) => [b.button, b.id]))
  const nuevos = botones.map((b) => ({ ...b, boton_id: ids.get(b.boton) ?? b.boton_id ?? null }))
  const filas = revisar(
    await ctx.admin
      .from('controles_acceso')
      .update({ control_id: remoto.id, botones: nuevos as unknown as Json })
      .eq('id', fila.id)
      .select('id'),
  )
  return (filas ?? []).length
}

async function crearControlRemoto(ctx: Contexto, tarea: Tarea, titular: string, fila: FilaControl, clave: string) {
  const botones = fila.botones as unknown as BotonLocal[]
  const remoto = await ctx.api.crearControl(
    ctx.instalacionId,
    { holder_id: titular, description: fila.descripcion ?? '', buttons: await botonesCuerpo(ctx, tarea, botones) },
    clave,
  )
  // Igual que las tarjetas: si la fila se borró mientras se creaba, se borra el control remoto.
  if ((await guardarControl(ctx, fila, botones, remoto)) === 0) {
    await ctx.api.borrarControl(ctx.instalacionId, remoto.id, `${clave}:compensar`)
  }
}

async function leerControl(ctx: Contexto, tarea: Tarea) {
  return revisar(await ctx.admin.from('controles_acceso').select('*').eq('id', tarea.entidad_id ?? -1).maybeSingle())
}

// ---------------------------------------------------------------------------
// PIN (por domicilio; el valor se lee de `pines_acceso`, nunca de la carga)

const pinFijar: Operacion = async (ctx, tarea) => {
  const fila = revisar(
    await ctx.admin.from('pines_acceso').select('pin').eq('domicilio_id', domicilioId(tarea)).maybeSingle(),
  )
  if (!fila) return
  await ctx.api.fijarPin(ctx.instalacionId, await titularDe(ctx, tarea), fila.pin)
}

const pinQuitar: Operacion = async (ctx, tarea) => {
  await ctx.api.quitarPin(ctx.instalacionId, await titularDe(ctx, tarea))
}

// ---------------------------------------------------------------------------
// Operaciones agrupables: `preparar` arma el elemento de lote y `aplicarResultado` hace lo que sigue a la
// llamada (guardar ids, compensar). La ejecución individual es preparar → llamada individual → aplicar.

export type Recurso = 'titulares' | 'tarjetas' | 'controles' | 'telefonos'

export type Preparada =
  | { tipo: 'elemento'; recurso: Recurso; elemento: LoteElemento<unknown>; estado?: unknown }
  | { tipo: 'omitida' }

type Elemento = Extract<Preparada, { tipo: 'elemento' }>

const RECURSOS: Record<string, Recurso | undefined> = { domicilio: 'titulares', tarjeta: 'tarjetas', control: 'controles', telefono: 'telefonos' }
const AGRUPABLES = new Set(['crear', 'actualizar', 'borrar'])

/** Recurso de lote de la tarea; `null` si no se puede agrupar. */
export function recursoDe(tarea: Tarea): Recurso | null {
  if (!AGRUPABLES.has(tarea.operacion)) return null
  return RECURSOS[tarea.entidad] ?? null
}

export function resultadoComoError(r: Extract<LoteResultado, { ok: false }>): AccessCoreError {
  return new AccessCoreError(r.status, r.code, r.message)
}

const OMITIDA: Preparada = { tipo: 'omitida' }

function elemento(tarea: Tarea, recurso: Recurso, op: LoteElemento<unknown>['op'], extra: { id?: string; data?: unknown }, estado?: unknown): Preparada {
  return { tipo: 'elemento', recurso, elemento: { ref: tarea.id, op, idempotency_key: tarea.id, ...extra }, estado }
}

/** Lee lo necesario y arma el elemento del lote. Lanza igual que la operación individual. */
export async function preparar(ctx: Contexto, tarea: Tarea): Promise<Preparada> {
  const recurso = recursoDe(tarea)
  if (!recurso) throw new Error(MSG_NO_SOPORTADA)
  switch (`${tarea.entidad}:${tarea.operacion}`) {
    case 'domicilio:crear': {
      const id = domicilioId(tarea)
      const dom = revisar(await ctx.admin.from('domicilios').select('titular_id').eq('id', id).maybeSingle())
      if (dom?.titular_id) return OMITIDA
      return elemento(tarea, recurso, 'create', { data: { kind: 'domicilio', ...cuerpoTitular(tarea) } }, { domicilioId: id })
    }
    case 'domicilio:actualizar':
      return elemento(tarea, recurso, 'update', { id: await titularDe(ctx, tarea), data: cuerpoTitular(tarea) })
    case 'domicilio:borrar': {
      // La fila local ya no existe: el id viene en la carga.
      const titular = carga(tarea).titular_id
      if (typeof titular !== 'string' || !titular) return OMITIDA
      return elemento(tarea, recurso, 'delete', { id: titular })
    }
    case 'tarjeta:crear': {
      const t = await leerTarjeta(ctx, tarea)
      if (!t || t.tarjeta_id) return OMITIDA // ya se borró o ya existe en access-core
      // El tipo de cuota ya no permite tarjeta: la creará `reconciliar` si se vuelve a permitir.
      if (!(await mediosPermitidos(ctx, tarea)).includes('tarjeta')) return OMITIDA
      const data = { card_code: Number(t.numero), holder_id: await titularDe(ctx, tarea), description: t.descripcion ?? '' }
      return elemento(tarea, recurso, 'create', { data }, { filaId: t.id })
    }
    case 'tarjeta:actualizar': {
      const t = await leerTarjeta(ctx, tarea)
      if (!t?.tarjeta_id) return OMITIDA // aún no existe en access-core: se manda completa al crearla
      return elemento(tarea, recurso, 'update', { id: t.tarjeta_id, data: { description: t.descripcion ?? '' } })
    }
    case 'tarjeta:borrar': {
      const externo = carga(tarea).tarjeta_id
      if (typeof externo !== 'string' || !externo) return OMITIDA
      return elemento(tarea, recurso, 'delete', { id: externo })
    }
    case 'control:crear': {
      const c = await leerControl(ctx, tarea)
      if (!c || c.control_id) return OMITIDA
      if (!(await mediosPermitidos(ctx, tarea)).includes('control')) return OMITIDA // igual que tarjetas
      const botones = c.botones as unknown as BotonLocal[]
      const titular = await titularDe(ctx, tarea)
      const data = { holder_id: titular, description: c.descripcion ?? '', buttons: await botonesCuerpo(ctx, tarea, botones) }
      return elemento(tarea, recurso, 'create', { data }, { filaId: c.id, botones })
    }
    case 'control:actualizar': {
      const c = await leerControl(ctx, tarea)
      if (!c?.control_id) return OMITIDA // aún no existe en access-core: se manda completo al crearlo
      const botones = c.botones as unknown as BotonLocal[]
      // La API exige `description` en el PUT.
      const data = { holder_id: await titularDe(ctx, tarea), description: c.descripcion ?? '', buttons: await botonesCuerpo(ctx, tarea, botones) }
      return elemento(tarea, recurso, 'update', { id: c.control_id, data }, { filaId: c.id, botones })
    }
    case 'control:borrar': {
      const externo = carga(tarea).control_id
      if (typeof externo !== 'string' || !externo) return OMITIDA
      return elemento(tarea, recurso, 'delete', { id: externo })
    }
    case 'telefono:crear': {
      const t = await leerTelefono(ctx, tarea)
      if (!t || t.telefono_id) return OMITIDA
      if (!(await mediosPermitidos(ctx, tarea)).includes('telefono')) return OMITIDA // igual que tarjetas
      const data = await cuerpoTelefono(ctx, await titularDe(ctx, tarea), t)
      return elemento(tarea, recurso, 'create', { data }, { filaId: t.id })
    }
    case 'telefono:actualizar': {
      const t = await leerTelefono(ctx, tarea)
      if (!t?.telefono_id) return OMITIDA // aún no existe en access-core: se manda completo al crearlo
      const data = await cuerpoTelefono(ctx, await titularDe(ctx, tarea), t)
      return elemento(tarea, recurso, 'update', { id: t.telefono_id, data })
    }
    case 'telefono:borrar': {
      const externo = carga(tarea).telefono_id
      if (typeof externo !== 'string' || !externo) return OMITIDA
      return elemento(tarea, recurso, 'delete', { id: externo })
    }
  }
  throw new Error(MSG_NO_SOPORTADA)
}

/** Lo que sigue a la llamada: guarda ids externos y compensa si la fila local ya no existe. */
export async function aplicarResultado(ctx: Contexto, tarea: Tarea, p: Elemento, r: LoteResultado): Promise<void> {
  const clave = `${tarea.entidad}:${tarea.operacion}`
  if (!r.ok) {
    // Borrar un titular o un teléfono que ya no existe en access-core se da por hecho.
    if ((clave === 'domicilio:borrar' || clave === 'telefono:borrar') && r.status === 404) return
    throw resultadoComoError(r)
  }
  switch (clave) {
    case 'domicilio:crear': {
      const { domicilioId: id } = p.estado as { domicilioId: number }
      // Solo si sigue sin titular: no pisa uno guardado por otra corrida (p. ej. tras cambiar la instalación).
      const filas = revisar(
        await ctx.admin.from('domicilios').update({ titular_id: r.id }).eq('id', id).is('titular_id', null).select('id'),
      )
      if ((filas ?? []).length > 0) return
      // Sin filas: el domicilio se eliminó mientras se creaba (o ya tenía otro titular). Se borra el recién
      // creado para no dejarlo huérfano; un 404 es que ya no existe.
      try {
        await ctx.api.borrarTitular(ctx.instalacionId, r.id, `${tarea.id}:huerfano`)
      } catch (e) {
        if (!(e instanceof AccessCoreError && e.status === 404)) throw e
      }
      return
    }
    case 'tarjeta:crear': {
      const { filaId } = p.estado as { filaId: number }
      await guardarTarjeta(ctx, filaId, r.id, tarea.id)
      return
    }
    case 'telefono:crear': {
      const { filaId } = p.estado as { filaId: number }
      await guardarTelefono(ctx, filaId, r.id, tarea.id)
      return
    }
    case 'control:crear':
    case 'control:actualizar': {
      const { filaId, botones } = p.estado as { filaId: number; botones: BotonLocal[] }
      // `data` es opcional en el lote: sin `buttons` se lee el control para no perder los `boton_id`.
      const botonesRemotos = (r.data as Control | undefined)?.buttons
      const remoto = Array.isArray(botonesRemotos)
        ? ({ id: r.id, buttons: botonesRemotos } as Control)
        : { ...(await ctx.api.obtenerControl(ctx.instalacionId, r.id)), id: r.id }
      // Al crear, igual que las tarjetas: si la fila se borró mientras tanto, se borra el control remoto.
      if ((await guardarControl(ctx, { id: filaId }, botones, remoto)) === 0 && clave === 'control:crear') {
        await ctx.api.borrarControl(ctx.instalacionId, r.id, `${tarea.id}:compensar`)
      }
      return
    }
  }
}

/** Llama al endpoint individual equivalente al elemento del lote y devuelve el recurso remoto. */
async function llamarIndividual(ctx: Contexto, { recurso, elemento: e }: Elemento): Promise<{ id: string }> {
  const inst = ctx.instalacionId
  const id = e.id ?? ''
  const k = e.idempotency_key
  const d = e.data as never
  switch (`${recurso}:${e.op}`) {
    case 'titulares:create': return ctx.api.crearTitular(inst, d, k)
    case 'titulares:update': return ctx.api.editarTitular(inst, id, d, k)
    case 'titulares:delete': return ctx.api.borrarTitular(inst, id, k)
    case 'tarjetas:create': return ctx.api.crearTarjeta(inst, d, k)
    case 'tarjetas:update': return ctx.api.editarTarjeta(inst, id, d, k)
    case 'tarjetas:delete': return ctx.api.borrarTarjeta(inst, id, k)
    case 'controles:create': return ctx.api.crearControl(inst, d, k)
    case 'controles:update': return ctx.api.reemplazarControl(inst, id, d, k)
    case 'controles:delete': return ctx.api.borrarControl(inst, id, k)
    case 'telefonos:create': return ctx.api.crearTelefono(inst, d, k)
    case 'telefonos:update': return ctx.api.editarTelefono(inst, id, d, k)
    case 'telefonos:delete': return ctx.api.borrarTelefono(inst, id, k)
  }
  throw new Error(MSG_NO_SOPORTADA)
}

/** Operación individual de una tarea agrupable: preparar → llamada individual → aplicar. */
const agrupable: Operacion = async (ctx, tarea) => {
  const p = await preparar(ctx, tarea)
  if (p.tipo === 'omitida') return
  let remoto: { id: string } | undefined
  try {
    remoto = await llamarIndividual(ctx, p)
  } catch (e) {
    if (!(e instanceof AccessCoreError)) throw e
    // `aplicarResultado` decide si el error se tolera (404 al borrar un titular o un teléfono); si no, se relanza el original.
    const fallo = { ref: tarea.id, ok: false as const, status: e.status, code: e.code, message: e.message }
    // Solo se reemplaza el error de la API; cualquier otro error inesperado se propaga tal cual.
    await aplicarResultado(ctx, tarea, p, fallo).catch((x) => {
      throw x instanceof AccessCoreError ? e : x
    })
    return
  }
  // Algunas respuestas no traen cuerpo (p. ej. un borrado): se usa el id del elemento.
  await aplicarResultado(ctx, tarea, p, { ref: tarea.id, ok: true, id: remoto?.id ?? p.elemento.id ?? '', data: remoto })
}

const OPERACIONES: Record<string, Operacion | undefined> = {
  'domicilio:crear': agrupable,
  'domicilio:actualizar': agrupable,
  'domicilio:asignar': domicilioAsignar,
  'domicilio:reconciliar': domicilioReconciliar,
  'domicilio:borrar': agrupable,
  'tarjeta:crear': agrupable,
  'tarjeta:actualizar': agrupable,
  'tarjeta:borrar': agrupable,
  'control:crear': agrupable,
  'control:actualizar': agrupable,
  'control:borrar': agrupable,
  'telefono:crear': agrupable,
  'telefono:actualizar': agrupable,
  'telefono:borrar': agrupable,
  'pin:fijar': pinFijar,
  'pin:quitar': pinQuitar,
}
