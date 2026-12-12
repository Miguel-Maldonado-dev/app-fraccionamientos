import * as WebBrowser from 'expo-web-browser'
import { abrirPago, guardarPagoEnCurso, retornoPago, tomarPagoEnCurso } from './abrir-pago.web'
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

test('recuerda las cuotas del pago entre la ida y el regreso de Stripe', () => {
  const datos = new Map<string, string>()
  const quitar = definirGlobal('sessionStorage', {
    setItem: (k: string, v: string) => datos.set(k, v),
    getItem: (k: string) => datos.get(k) ?? null,
    removeItem: (k: string) => datos.delete(k),
  })
  guardarPagoEnCurso([3, 4])
  expect(tomarPagoEnCurso()).toEqual([3, 4])
  expect(tomarPagoEnCurso()).toEqual([])
  quitar()
})
