import 'server-only'
import * as api from '@/lib/access-core'
import { AccessCoreError, AccessCoreNoConfigurado } from '@/lib/access-core'
import { createAdminClient } from '@/lib/supabase/admin'
import { MAX_LOTE, type LoteElemento, type LoteRespuesta } from '@/lib/access-core/tipos'
import { ETAPAS, planificarVuelta } from './etapas'
import { aplicarResultado, ejecutar, preparar, type Contexto, type Preparada, type Recurso } from './operaciones'
import { asignarEnGrupo } from './permisos-lote'
import { MAX_INTENTOS, proximoIntento } from './reintentos'
import type { Tarea } from './tipos'

/**
 * `omitidos`: fraccionamientos saltados porque otro trabajador tenía su lease (o su instalación cambió).
 * `noConfigurado`: la corrida se detuvo porque falta `ACCESS_CORE_API_KEY`.
 */
export type ResumenSincronizacion = {
  procesadas: number
  fallidas: number
  detenidoPor429: boolean
  omitidos: number
  noConfigurado?: boolean
}

type Opciones = { fraccionamientoId?: number; limite?: number; ahora?: Date }

/** Señal interna para cortar la corrida completa (429 o access-core sin configurar). */
class Detener extends Error {}

/** Nota en las tareas que quedaron sin enviar porque su domicilio se eliminó. */
export const MSG_DOMICILIO_ELIMINADO = 'Omitida: el domicilio se eliminó'

/** Pasadas máximas por fraccionamiento en una corrida (las extra solo si llegaron tareas nuevas). */
const MAX_PASADAS = 5

const ESPERA_429_S = 60
/** Se renueva el lease (300 s en la base) antes de cada lote y cada tantas llamadas individuales. */
const RENOVAR_CADA = 10
/**
 * Las tareas bloqueadas (domicilio sin `crear` en `ok` o sin titular) se saltan sin escribirse, así que
 * siguen siendo las más viejas. Se leen hasta `limite × LECTURA_POR_EJECUTADA` filas para que no llenen
 * el lote y dejen sin procesar a los demás domicilios; la lectura queda acotada aunque la cola sea enorme.
 */
const LECTURA_POR_EJECUTADA = 10
/** Tope de filas leídas por fraccionamiento: `limite` cuenta llamadas y un lote lleva hasta 200 tareas. */
const MAX_LECTURA = 2000

function revisar<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message)
  return r.data
}

/**
 * Procesa la cola de `sincronizaciones_acceso` contra access-core: por fraccionamiento con instalación,
 * las tareas `pendiente` vencidas en orden de `created_at`. `procesadas` cuenta las que quedaron `ok`;
 * `fallidas`, las que fallaron (reintentables o no).
 */
export async function procesarSincronizaciones(opciones: Opciones = {}): Promise<ResumenSincronizacion> {
  const { fraccionamientoId, limite = 50, ahora = new Date() } = opciones
  const admin = createAdminClient()
  const resumen: ResumenSincronizacion = { procesadas: 0, fallidas: 0, detenidoPor429: false, omitidos: 0 }

  let q = admin.from('fraccionamientos').select('id, instalacion_id')
  if (fraccionamientoId != null) q = q.eq('id', fraccionamientoId)
  const fraccionamientos = revisar(await q) ?? []

  try {
    for (const f of fraccionamientos) {
      if (!f.instalacion_id) continue
      const ctx: Contexto = { admin, instalacionId: f.instalacion_id, api }
      // Una corrida disparada mientras otra tiene el lease se omite, y la que lo tiene ya leyó sus tareas:
      // al soltarlo se revisa si llegaron tareas nuevas y, si sí, se procesa otra pasada.
      for (let pasada = 1; pasada <= MAX_PASADAS; pasada++) {
        const marca = new Date()
        const momento = opciones.ahora ?? marca
        let instalacionCambio = false
        const tomado = await conLease(ctx, f.id, resumen, async (renovar) => {
          // La instalación pudo cambiar entre la lectura y el lease: con el lease tomado ya no puede.
          const actual = revisar(
            await admin.from('fraccionamientos').select('instalacion_id').eq('id', f.id).maybeSingle(),
          )
          if (actual?.instalacion_id !== f.instalacion_id) {
            resumen.omitidos += 1
            instalacionCambio = true
            return
          }
          await procesarFraccionamiento(ctx, f.id, limite, momento, resumen, renovar)
        })
        // Sin lease, otro trabajador lo procesa y hará esta misma revisión al soltarlo.
        if (!tomado || instalacionCambio || !(await hayNuevas(ctx, f.id, marca))) break
      }
    }
  } catch (e) {
    if (!(e instanceof Detener)) throw e
  }
  return resumen
}

/**
 * Toma el lease del fraccionamiento con un token propio (si otro trabajador lo tiene, lo omite), ejecuta
 * `fn` y siempre lo libera. `renovar()` extiende el lease y devuelve si se sigue teniendo.
 */
async function conLease(
  ctx: Contexto,
  fraccionamientoId: number,
  resumen: ResumenSincronizacion,
  fn: (renovar: () => Promise<boolean>) => Promise<void>,
): Promise<boolean> {
  const token = crypto.randomUUID()
  const adquirir = async () =>
    revisar(
      await ctx.admin.rpc('adquirir_sincronizacion', { p_fraccionamiento_id: fraccionamientoId, p_token: token }),
    ) === true
  if (!(await adquirir())) {
    resumen.omitidos += 1
    return false
  }
  try {
    await fn(adquirir)
  } finally {
    revisar(await ctx.admin.rpc('liberar_sincronizacion', { p_fraccionamiento_id: fraccionamientoId, p_token: token }))
  }
  return true
}

/** Si hay tareas pendientes encoladas desde `marca` (llegaron mientras se procesaba). */
async function hayNuevas(ctx: Contexto, fraccionamientoId: number, marca: Date): Promise<boolean> {
  const filas = revisar(
    await ctx.admin
      .from('sincronizaciones_acceso')
      .select('id')
      .eq('fraccionamiento_id', fraccionamientoId)
      .eq('estado', 'pendiente')
      .gte('created_at', marca.toISOString())
      .limit(1),
  )
  return (filas ?? []).length > 0
}

async function procesarFraccionamiento(
  ctx: Contexto,
  fraccionamientoId: number,
  limite: number,
  ahora: Date,
  resumen: ResumenSincronizacion,
  renovar: () => Promise<boolean>,
) {
  const { admin } = ctx

  const tareas: Tarea[] =
    revisar(
      await admin
        .from('sincronizaciones_acceso')
        .select('*')
        .eq('fraccionamiento_id', fraccionamientoId)
        .eq('estado', 'pendiente')
        .lte('proximo_intento_at', ahora.toISOString())
        .order('created_at', { ascending: true })
        .limit(Math.min(limite * LECTURA_POR_EJECUTADA, MAX_LECTURA)),
    ) ?? []
  if (tareas.length === 0) return

  const { existentes, conTitular, esperandoCrear } = await estadoDomicilios(ctx, tareas)
  const esCrear = (t: Tarea) => t.entidad === 'domicilio' && t.operacion === 'crear'
  // `domicilio borrar` y `telefono borrar` llevan el id externo en la carga y no esperan nada: corren aunque
  // el domicilio ya se haya eliminado (borrar el titular no libera sus números en access-core).
  const esBorrar = (t: Tarea) => (t.entidad === 'domicilio' || t.entidad === 'telefono') && t.operacion === 'borrar'

  const pendientes = new Map<string, Tarea>()
  for (const tarea of tareas) {
    const d = tarea.domicilio_id
    if (d != null && !esBorrar(tarea) && !existentes.has(d)) {
      // El domicilio se eliminó: borrar su titular quita lo demás en access-core (salvo teléfonos, ver `esBorrar`).
      await actualizar(ctx, tarea, { estado: 'ok', ultimo_error: MSG_DOMICILIO_ELIMINADO, updated_at: ahora.toISOString() })
      continue
    }
    pendientes.set(tarea.id, tarea)
  }

  // Todo lo de un domicilio espera a su `domicilio crear` y a tener titular en access-core.
  const listaAhora = (t: Tarea) => {
    const d = t.domicilio_id
    return d == null || esCrear(t) || esBorrar(t) || (!esperandoCrear.has(d) && conTitular.has(d))
  }
  // Al planear también vale un `crear` del domicilio pendiente en la corrida: va antes, en titulares.
  let creandose = new Set<number | null>()
  const listaPlan = (t: Tarea) => listaAhora(t) || creandose.has(t.domicilio_id)

  let llamadas = 0
  let individuales = 0
  let resueltas = 0
  const resolver = (t: Tarea) => {
    pendientes.delete(t.id)
    resueltas += 1
  }
  const marcarOk = async (t: Tarea) => {
    // Un error de un intento anterior ya no aplica: la tarea terminó bien.
    await actualizar(ctx, t, { estado: 'ok', ultimo_error: null, updated_at: ahora.toISOString() })
    resumen.procesadas += 1
    const d = t.domicilio_id
    if (esCrear(t) && d != null) {
      conTitular.add(d)
      esperandoCrear.delete(d)
    }
    resolver(t)
  }
  const fallar = async (t: Tarea, error: Error) => {
    await registrarFallo(ctx, t, error, ahora, resumen)
    resolver(t)
  }
  /** Antes de una llamada: false si se alcanzó el límite o se perdió el lease. */
  const puedeLlamar = async (lote: boolean) => {
    if (llamadas >= limite) return false
    if (lote || (individuales > 0 && individuales % RENOVAR_CADA === 0)) return renovar()
    return true
  }
  /** Ejecuta una tarea con su endpoint individual; un 429 detiene la corrida como hoy. */
  const individual = async (t: Tarea): Promise<boolean> => {
    if (!(await puedeLlamar(false))) return false
    llamadas += 1
    individuales += 1
    const r = await ejecutar(ctx, t)
    if (r.ok) await marcarOk(t)
    else if (es429(r.error)) {
      await reprogramar429(ctx, [t], r.error, ahora, resumen)
      throw new Detener()
    } else await fallar(t, r.error)
    return true
  }

  for (;;) {
    resueltas = 0
    creandose = new Set([...pendientes.values()].filter(esCrear).map((t) => t.domicilio_id))
    const plan = planificarVuelta([...pendientes.values()], listaPlan)
    const retenidos = new Set<number>()
    for (const etapa of ETAPAS) {
      // Se revisa al ejecutar: un `crear` de esta vuelta pudo fallar.
      // Si una tarea planeada ya no está lista, las posteriores de su domicilio esperan a la siguiente vuelta.
      const grupo = plan.get(etapa)!.filter((t) => {
        const d = t.domicilio_id
        if (d != null && retenidos.has(d)) return false
        if (listaAhora(t)) return true
        if (d != null) retenidos.add(d)
        return false
      })
      if (grupo.length === 0) continue

      if (etapa === 'individual') {
        for (const t of grupo) if (!(await individual(t))) return
        continue
      }

      if (etapa === 'permisos') {
        if (grupo.length === 1) {
          if (!(await individual(grupo[0]))) return
          continue
        }
        if (!(await puedeLlamar(true))) return
        let r: Awaited<ReturnType<typeof asignarEnGrupo>>
        try {
          r = await asignarEnGrupo(ctx, grupo)
        } catch (e) {
          await errorDeGrupo(ctx, grupo, e, ahora, resumen) // sin `porTarea` siempre lanza
          return
        }
        llamadas += r.llamadas
        for (const t of grupo) {
          const res = r.resultados.get(t.id) ?? { ok: false as const, error: new Error(MSG_SIN_RESULTADO) }
          if (res.ok) await marcarOk(t)
          else await fallar(t, res.error)
        }
        continue
      }

      // Titulares, tarjetas, controles y teléfonos: preparar cada tarea y enviar lotes.
      const listas: { tarea: Tarea; p: Elemento }[] = []
      for (const t of grupo) {
        try {
          const p = await preparar(ctx, t)
          if (p.tipo === 'omitida') await marcarOk(t)
          else listas.push({ tarea: t, p })
        } catch (e) {
          await fallar(t, comoError(e))
        }
      }
      for (let i = 0; i < listas.length; i += MAX_LOTE) {
        const lote = listas.slice(i, i + MAX_LOTE)
        // Un grupo de una sola tarea va por el endpoint individual.
        if (lote.length === 1) {
          if (!(await individual(lote[0].tarea))) return
          continue
        }
        if (!(await puedeLlamar(true))) return
        llamadas += 1
        let respuesta: LoteRespuesta
        try {
          respuesta = await ENVIAR[etapa as Recurso](ctx, lote.map((x) => x.p.elemento))
        } catch (e) {
          await errorDeGrupo(ctx, lote.map((x) => x.tarea), e, ahora, resumen, async (t, err) => fallar(t, err))
          continue
        }
        if (!Array.isArray(respuesta?.results)) {
          // Respuesta mal formada: el lote pudo aplicarse; se reintenta (idempotente) sin detener la corrida.
          for (const { tarea: t } of lote) await fallar(t, new AccessCoreError(502, 'invalid_batch_response', MSG_LOTE_INVALIDO))
          continue
        }
        const porRef = new Map(respuesta.results.map((r) => [r.ref, r]))
        for (const { tarea: t, p } of lote) {
          const r = porRef.get(t.id)
          try {
            if (!r) throw new Error(MSG_SIN_RESULTADO)
            await aplicarResultado(ctx, t, p, r)
            await marcarOk(t)
          } catch (e) {
            await fallar(t, comoError(e))
          }
        }
      }
    }
    if (resueltas === 0) return
  }
}

type Elemento = Extract<Preparada, { tipo: 'elemento' }>

const ENVIAR: Record<Recurso, (ctx: Contexto, items: LoteElemento<unknown>[]) => Promise<LoteRespuesta>> = {
  titulares: (ctx, items) => ctx.api.loteTitulares(ctx.instalacionId, items as never),
  tarjetas: (ctx, items) => ctx.api.loteTarjetas(ctx.instalacionId, items as never),
  controles: (ctx, items) => ctx.api.loteControles(ctx.instalacionId, items as never),
  telefonos: (ctx, items) => ctx.api.loteTelefonos(ctx.instalacionId, items as never),
}

const MSG_LOTE_INVALIDO = 'Respuesta de lote inválida'
const MSG_SIN_RESULTADO = 'access-core no devolvió resultado para la tarea'

const comoError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)))
const es429 = (e: unknown): e is AccessCoreError => e instanceof AccessCoreError && e.status === 429

/**
 * Error de la llamada completa de un grupo (lote o `asignarEnGrupo`): sin configuración o 429 detienen la
 * corrida (el 429 reprograma todas las tareas del grupo); cualquier otro se registra en cada tarea con `porTarea`.
 * Si no hay `porTarea`, se relanza.
 */
async function errorDeGrupo(
  ctx: Contexto,
  tareas: Tarea[],
  e: unknown,
  ahora: Date,
  resumen: ResumenSincronizacion,
  porTarea?: (t: Tarea, error: Error) => Promise<void>,
) {
  if (e instanceof AccessCoreNoConfigurado) detenerNoConfigurado(e, resumen)
  if (es429(e)) {
    await reprogramar429(ctx, tareas, e, ahora, resumen)
    throw new Detener()
  }
  if (!porTarea) throw e
  for (const t of tareas) await porTarea(t, comoError(e))
}

function detenerNoConfigurado(error: AccessCoreNoConfigurado, resumen: ResumenSincronizacion): never {
  console.error(error.message)
  resumen.noConfigurado = true
  throw new Detener()
}

/** Reprograma con `Retry-After` (o 60 s) sin sumar intento; con `resumen` marca la corrida detenida por 429. */
async function reprogramar429(
  ctx: Contexto,
  tareas: Tarea[],
  error: AccessCoreError,
  ahora: Date,
  resumen?: ResumenSincronizacion,
) {
  const espera = (error.retryAfter ?? ESPERA_429_S) * 1000
  for (const tarea of tareas) {
    await actualizar(ctx, tarea, {
      proximo_intento_at: new Date(ahora.getTime() + espera).toISOString(),
      updated_at: ahora.toISOString(),
    })
  }
  if (resumen) resumen.detenidoPor429 = true
}

/**
 * Fallo de una tarea: sin configuración detiene la corrida; un 429 de la tarea solo la reprograma; lo demás
 * suma un intento y sigue la escalera hasta `MAX_INTENTOS`.
 */
async function registrarFallo(ctx: Contexto, tarea: Tarea, error: Error, ahora: Date, resumen: ResumenSincronizacion) {
  if (error instanceof AccessCoreNoConfigurado) detenerNoConfigurado(error, resumen)
  if (es429(error)) {
    await reprogramar429(ctx, [tarea], error, ahora)
    return
  }
  const intentos = tarea.intentos + 1
  const reintentable = error instanceof AccessCoreError && error.reintentable && intentos < MAX_INTENTOS
  await actualizar(ctx, tarea, {
    intentos,
    ultimo_error: error.message,
    estado: reintentable ? 'pendiente' : 'error',
    // La escalera cuenta los fallos previos: el primero espera ESCALERA_MS[0].
    ...(reintentable ? { proximo_intento_at: proximoIntento(tarea.intentos, ahora).toISOString() } : {}),
    updated_at: ahora.toISOString(),
  })
  resumen.fallidas += 1
}

/** Domicilios que existen, con `titular_id` y domicilios cuyo `domicilio crear` aún no está `ok`. */
async function estadoDomicilios(ctx: Contexto, tareas: Tarea[]) {
  const ids = [...new Set(tareas.map((t) => t.domicilio_id).filter((id): id is number => id != null))]
  const existentes = new Set<number>()
  const conTitular = new Set<number>()
  const esperandoCrear = new Set<number>()
  if (ids.length === 0) return { existentes, conTitular, esperandoCrear }

  const doms = revisar(await ctx.admin.from('domicilios').select('id, titular_id').in('id', ids)) ?? []
  for (const d of doms) {
    existentes.add(d.id)
    if (d.titular_id) conTitular.add(d.id)
  }

  const crear =
    revisar(
      await ctx.admin
        .from('sincronizaciones_acceso')
        .select('domicilio_id, estado')
        .eq('entidad', 'domicilio')
        .eq('operacion', 'crear')
        .in('domicilio_id', ids),
    ) ?? []
  for (const c of crear) if (c.estado !== 'ok' && c.domicilio_id != null) esperandoCrear.add(c.domicilio_id)
  return { existentes, conTitular, esperandoCrear }
}

async function actualizar(ctx: Contexto, tarea: Tarea, valores: Partial<Tarea>) {
  revisar(await ctx.admin.from('sincronizaciones_acceso').update(valores).eq('id', tarea.id))
}
