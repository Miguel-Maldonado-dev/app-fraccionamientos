import { MSG_CUENTA_CONECTADA, MSG_CUENTA_NO_MX, MSG_OAUTH_CANCELADO } from './cuentas'
import { avisoOAuth, mensajeOAuth, MSG_OAUTH_INVALIDO } from './mensajes-oauth'

describe('mensajes de OAuth', () => {
  it('traduce los códigos y trata los desconocidos como inválidos', () => {
    expect(mensajeOAuth('conectada')).toBe(MSG_CUENTA_CONECTADA)
    expect(mensajeOAuth('cancelado')).toBe(MSG_OAUTH_CANCELADO)
    expect(mensajeOAuth('no_mx')).toBe(MSG_CUENTA_NO_MX)
    expect(mensajeOAuth('x')).toBe(MSG_OAUTH_INVALIDO)
    expect(mensajeOAuth(undefined)).toBe(MSG_OAUTH_INVALIDO)
  })

  it('avisoOAuth solo reconoce stripe=oauth', () => {
    expect(avisoOAuth({ stripe: 'oauth', ok: '1', msg: 'conectada' })).toEqual({ ok: true, mensaje: MSG_CUENTA_CONECTADA })
    expect(avisoOAuth({ stripe: 'oauth', ok: '0', msg: 'cancelado' })?.ok).toBe(false)
    expect(avisoOAuth({ stripe: 'retorno' })).toBeNull()
  })
})
