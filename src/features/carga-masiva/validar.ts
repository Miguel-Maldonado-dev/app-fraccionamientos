import { MAX_NUMERO_TARJETA } from '@/features/accesos/schemas'
import { MAX_RF_CODE } from '@/features/controles/schemas'
import { normalizarTelefono } from '@/features/residentes/telefono'
import { toTitleCase } from '@/lib/text'
import {
  claveControl,
  normalizarClave,
  normalizarDireccion,
  type BotonCarga,
  type DatosControl,
  type DatosDomicilio,
  type DatosTarjeta,
  type FilaPrevia,
  type Snapshot,
  type TipoCarga,
} from './tipos'

export const MSG_DOMICILIO_EXISTENTE = 'Domicilio existente: revisar manualmente'
export const MSG_CUENTA_EXISTENTE = 'Cuenta existente: se vinculará'
export const msgMismaCuenta = (direccion: string) => `Misma cuenta que ${direccion}`
export const msgTopeTarjetas = (max: number) => `El domicilio ya tiene el máximo de tarjetas (${max})`
export const msgTopeControles = (max: number) => `El domicilio ya tiene el máximo de controles (${max})`

const MAX_DESCRIPCION = 60

const nulo = (s: string | undefined) => (s && s.trim() !== '' ? s.trim() : null)

const numeroFila = (f: Record<string, string>, i: number) => Number(f.__fila) || i + 2

function fechaValida(a: number, m: number, d: number): string | null {
  const fecha = new Date(Date.UTC(a, m - 1, d))
  if (a < 1900 || fecha.getUTCFullYear() !== a || fecha.getUTCMonth() !== m - 1 || fecha.getUTCDate() !== d) return null
  return fecha.toISOString().slice(0, 10)
}

/** `AAAA-MM-DD`, `DD/MM/AAAA` o número de serie de Excel → `AAAA-MM-DD`; vacía ⇒ `hoy`; inválida ⇒ null. */
export function parsearFecha(valor: string, hoy: string): string | null {
  const v = valor.trim()
  if (v === '') return hoy
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(v)
  if (m) return fechaValida(Number(m[1]), Number(m[2]), Number(m[3]))
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(v)
  if (m) return fechaValida(Number(m[3]), Number(m[2]), Number(m[1]))
  if (/^\d{1,5}(\.\d+)?$/.test(v)) {
    // Serie de Excel (sistema 1900): el día 0 es 1899-12-30; la fracción es la hora.
    const fecha = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(v)) * 86400000)
    return fechaValida(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, fecha.getUTCDate())
  }
  return null
}

/** Entero decimal de 1 a 10 dígitos ≤ `max`, sin ceros a la izquierda; null si no cumple. */
function parsearEntero32(valor: string, max: number): string | null {
  if (!/^\d{1,10}$/.test(valor) || Number(valor) > max) return null
  return String(Number(valor))
}

export const msgExcedeTopeDomicilios = (max: number) =>
  `Excede el máximo de domicilios del fraccionamiento (${max})`

function validarDomicilios(filas: Record<string, string>[], snap: Snapshot, hoy: string): FilaPrevia[] {
  const enArchivo = new Set<string>()
  const telefonos = new Map<string, string>()
  // Lugares libres según el tope del fraccionamiento; cada fila "crear" ocupa uno. Las cuentas de servicio
  // están en `direcciones` pero no ocupan lugar (el trigger de la base tampoco las cuenta).
  const ocupados = snap.domiciliosOcupados ?? snap.direcciones.size
  let libres = snap.maxDomicilios === undefined ? Infinity : Math.max(0, snap.maxDomicilios - ocupados)
  return filas.map((f, i) => {
    const direccion = normalizarDireccion(f.direccion ?? '')
    const residente = nulo(f.residente) ? toTitleCase(f.residente) : null
    const telefonoCrudo = nulo(f.telefono)
    const telefono = telefonoCrudo ? normalizarTelefono(telefonoCrudo) : null
    const tipoCuota = nulo(f.tipo_cuota)
    const tipoCuotaId = tipoCuota ? (snap.tiposCuota.get(normalizarClave(tipoCuota)) ?? null) : null
    const fechaAlta = parsearFecha(f.fecha_alta ?? '', hoy)
    const datos: DatosDomicilio = {
      direccion,
      residente,
      telefono: telefono ?? telefonoCrudo,
      tipoCuotaId,
      fechaAlta: fechaAlta ?? (f.fecha_alta ?? ''),
      observaciones: nulo(f.observaciones),
    }
    const base = { fila: numeroFila(f, i), datos }
    const error = (motivo: string): FilaPrevia => ({ ...base, estado: 'error', motivo, advertencias: [] })

    if (direccion === '') return error('La dirección es obligatoria')
    if (telefonoCrudo && !telefono) return error('El teléfono debe tener 10 dígitos')
    if (telefono && !residente) return error('El teléfono requiere el nombre del residente')
    if (tipoCuota && tipoCuotaId === null) return error(`Tipo de cuota inexistente: ${tipoCuota}`)
    if (!fechaAlta) return error('Fecha de alta inválida (usa AAAA-MM-DD o DD/MM/AAAA)')
    if (enArchivo.has(direccion)) return error('Dirección duplicada en el archivo')
    enArchivo.add(direccion)

    if (snap.direcciones.has(direccion)) {
      return { ...base, estado: 'omitir', motivo: 'Ya existe', advertencias: [MSG_DOMICILIO_EXISTENTE] }
    }
    if (libres <= 0) return error(msgExcedeTopeDomicilios(snap.maxDomicilios ?? 0))
    libres -= 1
    const advertencias: string[] = []
    if (telefono) {
      const previa = telefonos.get(telefono)
      if (previa !== undefined) advertencias.push(msgMismaCuenta(previa))
      else {
        telefonos.set(telefono, direccion)
        if (snap.telefonosConCuenta.has(telefono)) advertencias.push(MSG_CUENTA_EXISTENTE)
      }
    }
    return { ...base, estado: 'crear', advertencias }
  })
}

function validarDescripcion(f: Record<string, string>): { descripcion: string | null; error?: string } {
  const descripcion = nulo(f.descripcion)
  if (descripcion && descripcion.length > MAX_DESCRIPCION) {
    return { descripcion, error: 'Descripción: máximo 60 caracteres' }
  }
  return { descripcion }
}

function validarTarjetas(filas: Record<string, string>[], snap: Snapshot): FilaPrevia[] {
  const enArchivo = new Set<string>()
  // Tarjetas por crear en el archivo, por domicilio (se suman a las existentes contra el tope).
  const nuevas = new Map<number, number>()
  return filas.map((f, i) => {
    const direccion = normalizarDireccion(f.direccion ?? '')
    const domicilioId = snap.direcciones.get(direccion) ?? null
    const crudo = (f.tarjeta ?? '').trim()
    const numero = parsearEntero32(crudo, MAX_NUMERO_TARJETA)
    const { descripcion, error: errorDescripcion } = validarDescripcion(f)
    const datos: DatosTarjeta = { direccion, domicilioId, numero: numero ?? crudo, descripcion }
    const base = { fila: numeroFila(f, i), datos }
    const error = (motivo: string): FilaPrevia => ({ ...base, estado: 'error', motivo, advertencias: [] })

    if (direccion === '') return error('La dirección es obligatoria')
    if (crudo === '') return error('El número de tarjeta es obligatorio')
    if (!numero) return error('Número de tarjeta inválido (decimal de 0 a 4294967295)')
    if (errorDescripcion) return error(errorDescripcion)
    if (domicilioId === null) return error('El domicilio no existe')
    if (enArchivo.has(numero)) return error('Tarjeta duplicada en el archivo')
    enArchivo.add(numero)
    if (snap.tarjetas.has(numero)) {
      return { ...base, estado: 'omitir', motivo: 'La tarjeta ya existe', advertencias: [] }
    }
    const total = (snap.tarjetasPorDomicilio.get(domicilioId) ?? 0) + (nuevas.get(domicilioId) ?? 0)
    if (total >= snap.limites.maxTarjetas) return error(msgTopeTarjetas(snap.limites.maxTarjetas))
    nuevas.set(domicilioId, (nuevas.get(domicilioId) ?? 0) + 1)
    return { ...base, estado: 'crear', advertencias: [] }
  })
}

const COLUMNAS_BOTON = ['boton1', 'boton2', 'boton3', 'boton4'] as const

function validarControles(filas: Record<string, string>[], snap: Snapshot): FilaPrevia[] {
  const enArchivo = new Set<string>()
  const nuevos = new Map<number, number>()
  return filas.map((f, i) => {
    const direccion = normalizarDireccion(f.direccion ?? '')
    const domicilioId = snap.direcciones.get(direccion) ?? null
    const botones: BotonCarga[] = []
    const invalidos: number[] = []
    COLUMNAS_BOTON.forEach((col, b) => {
      const crudo = (f[col] ?? '').trim()
      if (crudo === '') return
      const rf = parsearEntero32(crudo, MAX_RF_CODE)
      if (rf === null) invalidos.push(b + 1)
      else botones.push({ boton: b as BotonCarga['boton'], rf_code: Number(rf) })
    })
    const { descripcion, error: errorDescripcion } = validarDescripcion(f)
    const datos: DatosControl = { direccion, domicilioId, botones, descripcion }
    const base = { fila: numeroFila(f, i), datos }
    const error = (motivo: string): FilaPrevia => ({ ...base, estado: 'error', motivo, advertencias: [] })

    if (direccion === '') return error('La dirección es obligatoria')
    if (invalidos.length > 0) {
      return error(`Código RF inválido en botón ${invalidos.join(', ')} (decimal de 0 a 4294967295)`)
    }
    if (botones.length === 0) return error('Captura el código de al menos un botón')
    if (errorDescripcion) return error(errorDescripcion)
    if (domicilioId === null) return error('El domicilio no existe')
    const clave = claveControl(botones.map((b) => b.rf_code))
    const llave = `${domicilioId}|${clave}`
    if (enArchivo.has(llave)) return error('Control duplicado en el archivo')
    enArchivo.add(llave)
    if (snap.controles.get(domicilioId)?.includes(clave)) {
      return { ...base, estado: 'omitir', motivo: 'El control ya existe en el domicilio', advertencias: [] }
    }
    const total = (snap.controles.get(domicilioId)?.length ?? 0) + (nuevos.get(domicilioId) ?? 0)
    if (total >= snap.limites.maxControles) return error(msgTopeControles(snap.limites.maxControles))
    nuevos.set(domicilioId, (nuevos.get(domicilioId) ?? 0) + 1)
    return { ...base, estado: 'crear', advertencias: [] }
  })
}

/** Valida cada fila contra el archivo y lo existente. Puro: no toca la base de datos. `hoy` = AAAA-MM-DD. */
export function validar(tipo: TipoCarga, filas: Record<string, string>[], snap: Snapshot, hoy: string): FilaPrevia[] {
  if (tipo === 'domicilios') return validarDomicilios(filas, snap, hoy)
  if (tipo === 'tarjetas') return validarTarjetas(filas, snap)
  return validarControles(filas, snap)
}
