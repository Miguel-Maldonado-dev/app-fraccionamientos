import { api, ApiError, esCambioPassword } from './api'
import { supabase } from './supabase'
import { correoSintetico, normalizarTelefono } from './telefono'

export type DomicilioYo = {
  id: number
  direccion: string
  fraccionamiento: string
  es_principal: boolean
  /** Nombre del residente en ese domicilio. */
  nombre: string
  /** Tope de residentes registrados por domicilio; ausente en servidores viejos ⇒ sin tope en la app. */
  max_residentes?: number
}
export type Yo = { telefono: string; domicilios: DomicilioYo[] }

export const MENSAJE_CREDENCIALES = 'Teléfono o contraseña incorrectos'
export const MENSAJE_SIN_ACCESO = 'Tu cuenta no tiene acceso a la app. Contacta a la administración.'
export const MENSAJE_OTRO_DISPOSITIVO =
  'Esta cuenta está ligada a otro dispositivo. Pide a la administración que la desligue.'

export type ResultadoEntrar =
  | { ok: true; yo: Yo }
  | { ok: false; mensaje: string; /** La sesión sigue abierta: debe crear su contraseña. */ cambiarPassword?: true }

export const MENSAJE_CAMBIAR_PASSWORD = 'Debes cambiar tu contraseña'

export const MENSAJE_SIN_CONEXION = 'Sin conexión, intenta de nuevo'
export const MENSAJE_GENERICO = 'Ocurrió un error, intenta de nuevo'

/** Mensaje para un error de `signInWithPassword` según su status HTTP. */
export function mensajeErrorLogin(status: number | undefined): string {
  if (status === 429) return 'Demasiados intentos, espera un momento'
  if (status !== undefined && status >= 500) return MENSAJE_GENERICO
  if (status === 0) return MENSAJE_SIN_CONEXION
  return MENSAJE_CREDENCIALES
}

/** true si el error de `/api/app/yo` significa que la sesión no sirve y hay que cerrarla. */
export function debeCerrarSesion(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 401 || (e.status === 403 && e.codigo === 'otro_dispositivo'))
}

/** Mapea un error de `/api/app/yo` al mensaje para el usuario (cerrando sesión antes). */
export function mensajeDeErrorYo(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 401) return MENSAJE_SIN_ACCESO
    if (e.status === 403 && e.codigo === 'otro_dispositivo') return MENSAJE_OTRO_DISPOSITIVO
    return e.mensaje
  }
  return MENSAJE_GENERICO
}

/**
 * Reemplaza la contraseña temporal (`POST /api/app/password`; el servidor quita la marca). Al cambiar la
 * contraseña, Supabase cierra todas las sesiones de la cuenta, incluida la de este teléfono: se vuelve a
 * iniciar sesión con la nueva para seguir dentro de la app.
 */
export async function cambiarPassword(nueva: string): Promise<void> {
  const { data } = await supabase.auth.getSession()
  const email = data.session?.user?.email
  await api('/api/app/password', { method: 'POST', body: JSON.stringify({ nueva }) })
  if (!email) return
  const { error } = await supabase.auth.signInWithPassword({ email, password: nueva })
  if (error) throw new ApiError(401, 'Tu contraseña se cambió. Inicia sesión con la nueva contraseña.')
}

export async function cargarYo(): Promise<Yo> {
  return api<Yo>('/api/app/yo')
}

/** Login con teléfono + contraseña; valida acceso con `GET /api/app/yo`. */
export async function entrar(telefono: string, password: string): Promise<ResultadoEntrar> {
  const tel = normalizarTelefono(telefono)
  if (!tel || !password) return { ok: false, mensaje: MENSAJE_CREDENCIALES }
  let error: unknown
  try {
    ;({ error } = await supabase.auth.signInWithPassword({ email: correoSintetico(tel), password }))
  } catch {
    return { ok: false, mensaje: MENSAJE_SIN_CONEXION }
  }
  if (error) {
    return { ok: false, mensaje: mensajeErrorLogin((error as { status?: number }).status) }
  }
  try {
    return { ok: true, yo: await cargarYo() }
  } catch (e) {
    if (esCambioPassword(e)) return { ok: false, mensaje: MENSAJE_CAMBIAR_PASSWORD, cambiarPassword: true }
    await supabase.auth.signOut()
    return { ok: false, mensaje: mensajeDeErrorYo(e) }
  }
}
