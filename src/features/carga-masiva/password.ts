/** Sin caracteres confundibles (I, L, O, i, l, o, 0, 1). */
export const ALFABETO_PASSWORD = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
export const LONGITUD_PASSWORD = 10

/** Contraseña temporal aleatoria (`crypto.getRandomValues`, con rechazo para no sesgar el alfabeto). */
export function generarPassword(): string {
  const n = ALFABETO_PASSWORD.length
  const limite = 256 - (256 % n)
  let password = ''
  while (password.length < LONGITUD_PASSWORD) {
    const bytes = crypto.getRandomValues(new Uint8Array(LONGITUD_PASSWORD * 2))
    for (const b of bytes) {
      if (b < limite && password.length < LONGITUD_PASSWORD) password += ALFABETO_PASSWORD[b % n]
    }
  }
  return password
}
