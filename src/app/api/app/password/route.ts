import { createClient } from '@supabase/supabase-js'
import { autenticarResidente, jsonError, respuestaAuth } from '@/lib/app-auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { SUPABASE_KEY, SUPABASE_URL } from '@/lib/supabase/env'

const MIN_PASSWORD = 8
const MAX_PASSWORD = 72

const MSG_INVALIDA = 'Solicitud inválida'
const MSG_CORTA = 'La contraseña debe tener al menos 8 caracteres'
const MSG_LARGA = 'La contraseña no puede tener más de 72 caracteres'
const MSG_IGUAL = 'La nueva contraseña debe ser distinta de la temporal'
const MSG_NO_REQUIERE = 'Tu cuenta no tiene una contraseña temporal; cámbiala desde Cuenta.'
const MSG_ERROR = 'No se pudo cambiar la contraseña'

/**
 * POST `{ nueva }`: solo para cuentas con contraseña temporal (`debe_cambiar_password`). La identidad ya
 * la prueban el token y el dispositivo ligado, así que no se pide la temporal. Para exigir que la nueva
 * sea distinta, se intenta iniciar sesión con ella en un cliente aislado: si entra, es la misma.
 * Cambia la contraseña (service-role) y quita la marca. Única ruta exenta del bloqueo por la marca.
 */
export async function POST(request: Request) {
  const auth = await autenticarResidente(request)
  if (!auth.ok) return respuestaAuth(auth)

  let cuerpo: { nueva?: unknown } | null
  try {
    cuerpo = (await request.json()) as typeof cuerpo
  } catch {
    cuerpo = null
  }
  const nueva = cuerpo?.nueva
  if (typeof nueva !== 'string') return jsonError(400, MSG_INVALIDA)
  if (nueva.length < MIN_PASSWORD) return jsonError(400, MSG_CORTA)
  if (nueva.length > MAX_PASSWORD) return jsonError(400, MSG_LARGA)

  const admin = createAdminClient()
  const { data: cuenta, error: errCuenta } = await admin
    .from('cuentas_residente')
    .select('debe_cambiar_password')
    .eq('user_id', auth.userId)
    .maybeSingle()
  if (errCuenta) return jsonError(500, MSG_ERROR)
  if (!cuenta?.debe_cambiar_password) return jsonError(409, MSG_NO_REQUIERE)

  const { data: usuario, error: errUsuario } = await admin.auth.admin.getUserById(auth.userId)
  const email = usuario?.user?.email
  if (errUsuario || !email) return jsonError(500, MSG_ERROR)

  const misma = await verificar(email, nueva)
  if (misma === 'limite') return jsonError(429, 'Demasiados intentos, espera un momento')
  if (misma === 'ok') return jsonError(400, MSG_IGUAL)

  const { error: errUpdate } = await admin.auth.admin.updateUserById(auth.userId, { password: nueva })
  if (errUpdate) return jsonError(500, MSG_ERROR)

  return quitarMarca(admin, auth.userId)
}

/** Inicia sesión en un cliente aislado (sin persistir) y cierra solo esa sesión. */
async function verificar(email: string, password: string): Promise<'ok' | 'error' | 'limite'> {
  const cliente = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
  const { data, error } = await cliente.auth.signInWithPassword({ email, password })
  if (error?.status === 429) return 'limite'
  if (error || !data.session) return 'error'
  await cliente.auth.signOut({ scope: 'local' }).catch(() => {})
  return 'ok'
}

async function quitarMarca(admin: ReturnType<typeof createAdminClient>, userId: string) {
  // La contraseña ya cambió: se reintenta una vez quitar la marca para no dejar la cuenta bloqueada.
  for (let intento = 0; intento < 2; intento++) {
    const { error } = await admin.from('cuentas_residente').update({ debe_cambiar_password: false }).eq('user_id', userId)
    if (!error) return new Response(null, { status: 204 })
    console.error('No se pudo quitar debe_cambiar_password', error)
  }
  return jsonError(500, MSG_ERROR)
}
