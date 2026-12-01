import * as WebBrowser from 'expo-web-browser'
import { abrirPago, retornoPago } from './abrir-pago.web'
import { definirGlobal } from './test-web'

const assign = jest.fn()
let restaurar: () => void
beforeEach(() => (restaurar = definirGlobal('location', { origin: 'https://app.weadmi.com', assign })))
afterEach(() => restaurar())

test('retorno al origen de la PWA en /pagos?retorno=1', () => {
  expect(retornoPago()).toBe('https://app.weadmi.com/pagos?retorno=1')
})

test('abre Stripe en la misma pestaña y no confirma aquí', async () => {
  expect(await abrirPago('https://checkout.stripe.com/x', retornoPago())).toBe(false)
  expect(assign).toHaveBeenCalledWith('https://checkout.stripe.com/x')
  expect(WebBrowser.openAuthSessionAsync).not.toHaveBeenCalled()
})
