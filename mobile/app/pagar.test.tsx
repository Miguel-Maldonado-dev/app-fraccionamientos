import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import * as Clipboard from 'expo-clipboard'
import * as WebBrowser from 'expo-web-browser'
import { supabase } from '../src/lib/supabase'
import { params, router } from '../src/lib/test-router'
import { consulta, respuesta, sesion } from '../src/lib/test-utils'
import Pagar from './pagar'
import RetornoPagos from './pagos'

jest.mock('../src/lib/supabase')
jest.mock('expo-router', () => require('../src/lib/test-router').mockRouter)
jest.mock('../src/sesion', () => require('../src/lib/test-qr').mockSesion)
const auth = supabase.auth as unknown as Record<string, jest.Mock>
const fetchMock = jest.fn()
const abrir = WebBrowser.openAuthSessionAsync as jest.Mock

const cuota = (id: number, importe: number, extra: object = {}) => ({ id, concepto: 'Mantenimiento', periodo: `P${id}`, importe, vencida: false, en_proceso: false, ...extra })
const opciones = (over: object = {}) => ({
  disponible: true,
  comision_a_cargo: 'fraccionamiento',
  tarifa: { pct: 0.036, fijo: 3 },
  cuotas: [cuota(1, 500), cuota(2, 50)],
  ...over,
})

let respuestasOpciones: (() => Response)[] = []
let sesionRes: () => Response = () => respuesta(200, { url: 'https://checkout.stripe.com/x', expira: '2026-11-27T21:35:00.000Z', importe: 550, comision: 0, total: 550 })
function servir(base: object = {}) {
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/pagos/opciones')) return (respuestasOpciones.shift() ?? (() => respuesta(200, opciones(base))))()
    if (url.endsWith('/pagos/sesion')) return sesionRes()
    return respuesta(404, { error: 'x' })
  })
}

beforeEach(() => {
  jest.clearAllMocks()
  params.current = {}
  respuestasOpciones = []
  sesionRes = () => respuesta(200, { url: 'https://checkout.stripe.com/x', expira: '2026-11-27T21:35:00.000Z', importe: 550, comision: 0, total: 550 })
  global.fetch = fetchMock as unknown as typeof fetch
  auth.getSession.mockResolvedValue(sesion('t'))
})
afterEach(() => jest.useRealTimers())

const llamadasSesion = () => fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/pagos/sesion'))

test('todas marcadas por omisión; desmarcar cambia el total', async () => {
  servir()
  await render(<Pagar />)
  expect(await screen.findByText(/Pagar \$550\.00/)).toBeTruthy()
  expect(screen.getByTestId('cuota-1').props.accessibilityState.checked).toBe(true)
  await fireEvent.press(screen.getByTestId('cuota-2'))
  expect(screen.getByText(/Pagar \$500\.00/)).toBeTruthy()
  expect(screen.queryByText('Incluye la comisión del procesador de pagos')).toBeNull()
})

test('comisión del residente: línea de comisión y aviso', async () => {
  servir({ comision_a_cargo: 'residente', cuotas: [cuota(1, 550)] })
  await render(<Pagar />)
  expect(await screen.findByText('Comisión por pago en línea')).toBeTruthy()
  expect(screen.getByText('Incluye la comisión del procesador de pagos')).toBeTruthy()
  expect(screen.getByText(/Pagar \$577\.61/)).toBeTruthy()
})

test('pago iniciado: se puede retomar; solo sus cuotas quedan marcadas', async () => {
  servir({ cuotas: [cuota(1, 500), cuota(2, 50, { en_proceso: true })] })
  await render(<Pagar />)
  expect(await screen.findByText('Pago iniciado · toca Pagar para continuar')).toBeTruthy()
  expect(screen.getByTestId('cuota-2').props.accessibilityState).toMatchObject({ checked: true, disabled: false })
  expect(screen.getByTestId('cuota-1').props.accessibilityState).toMatchObject({ checked: false, disabled: false })
  expect(screen.getByText(/Pagar \$50\.00/)).toBeTruthy()
})

test('copiar enlace crea la sesión y copia la URL', async () => {
  servir()
  await render(<Pagar />)
  await screen.findByTestId('copiar')
  await fireEvent.press(screen.getByTestId('copiar'))
  expect(await screen.findByText('Enlace copiado')).toBeTruthy()
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://checkout.stripe.com/x')
  expect(JSON.parse(llamadasSesion()[0][1].body)).toEqual({ cuota_ids: [1, 2] })
})

test('409: muestra el mensaje del servidor', async () => {
  servir()
  sesionRes = () => respuesta(409, { error: 'Ya hay un pago en proceso para alguna de estas cuotas' })
  await render(<Pagar />)
  await screen.findByTestId('pagar')
  await fireEvent.press(screen.getByTestId('pagar'))
  expect(await screen.findByText('Ya hay un pago en proceso para alguna de estas cuotas')).toBeTruthy()
  expect(abrir).not.toHaveBeenCalled()
})

test('pagar abre el navegador y al cerrar confirma "Pago registrado"', async () => {
  servir()
  await render(<Pagar />)
  await screen.findByTestId('pagar')
  respuestasOpciones = [() => respuesta(200, opciones({ cuotas: [] }))]
  const q = consulta([
    { id: 77, cuota_id: 1, concepto: 'Mantenimiento', importe: 500, tiene_recibo: true, metodo_pago: 'Tarjeta (en línea)' },
    { id: 78, cuota_id: 2, concepto: 'Mantenimiento', importe: 50, tiene_recibo: true, metodo_pago: 'Tarjeta (en línea)' },
  ])
  ;(supabase.from as jest.Mock).mockReturnValue(q)
  await fireEvent.press(screen.getByTestId('pagar'))
  expect(await screen.findByText('Pago registrado')).toBeTruthy()
  expect(abrir).toHaveBeenCalledWith('https://checkout.stripe.com/x', 'weadmi://pagos')
  expect(JSON.parse(fetchMock.mock.calls.find(([u]) => String(u).endsWith('/pagos/sesion'))![1].body)).toMatchObject({ retorno: 'weadmi://pagos' })
  expect(supabase.from).toHaveBeenCalledWith('pagos_info')
  expect(q.in).toHaveBeenCalledWith('cuota_id', [1, 2])
  await fireEvent.press(screen.getByLabelText('Ver recibo 77'))
  expect(router.push).toHaveBeenCalledWith('/recibo/77')
})

test('la cuota desapareció pero el pago no fue en línea: no confirma', async () => {
  servir()
  await render(<Pagar />)
  await screen.findByTestId('pagar')
  respuestasOpciones = [() => respuesta(200, opciones({ cuotas: [] }))]
  ;(supabase.from as jest.Mock).mockReturnValue(
    consulta([{ id: 70, cuota_id: 1, concepto: 'Mantenimiento', importe: 500, tiene_recibo: true, metodo_pago: 'Efectivo' }]),
  )
  await fireEvent.press(screen.getByTestId('pagar'))
  expect(await screen.findByText('No pudimos confirmar tu pago. Si se cobró, el administrador lo revisará.')).toBeTruthy()
  expect(screen.queryByText('Pago registrado')).toBeNull()
  expect(screen.queryByLabelText('Ver recibo 70')).toBeNull()
})

test('el total del servidor difiere: no abre el navegador, actualiza el total y avisa', async () => {
  servir()
  sesionRes = () =>
    respuesta(200, { url: 'https://checkout.stripe.com/y', expira: '2026-11-27T21:35:00.000Z', importe: 550, comision: 27.5, total: 577.5 })
  await render(<Pagar />)
  await screen.findByText(/Pagar \$550\.00/)
  await fireEvent.press(screen.getByTestId('pagar'))
  expect(await screen.findByText('El total cambió a $577.50. Revisa y vuelve a tocar Pagar.')).toBeTruthy()
  expect(abrir).not.toHaveBeenCalled()
  expect(screen.getByText(/Pagar \$577\.50/)).toBeTruthy()
  expect(screen.getByText('Comisión por pago en línea')).toBeTruthy()
  // Segundo toque: ya coincide y abre el pago.
  respuestasOpciones = [() => respuesta(200, opciones({ cuotas: [] }))]
  ;(supabase.from as jest.Mock).mockReturnValue(consulta([]))
  await fireEvent.press(screen.getByTestId('pagar'))
  await screen.findByTestId('confirmacion')
  expect(abrir).toHaveBeenCalledWith('https://checkout.stripe.com/y', 'weadmi://pagos')
})

test('sin confirmar: reintenta 5 veces cada 3 s y luego avisa que puede tardar', async () => {
  servir()
  await render(<Pagar />)
  await screen.findByTestId('pagar')
  jest.useFakeTimers()
  const antes = fetchMock.mock.calls.length
  await act(async () => {
    fireEvent.press(screen.getByTestId('pagar'))
  })
  expect(screen.getByText('Estamos confirmando tu pago')).toBeTruthy()
  for (let i = 0; i < 5; i++) await act(async () => void (await jest.advanceTimersByTimeAsync(3000)))
  const opcionesTras = fetchMock.mock.calls.slice(antes).filter(([u]) => String(u).endsWith('/pagos/opciones'))
  // 1 consulta inmediata + 5 reintentos + la recarga final de la pantalla
  expect(opcionesTras).toHaveLength(7)
  expect(screen.getByText('Tu pago puede tardar unos minutos en reflejarse. Si ya se cobró, se registrará automáticamente.')).toBeTruthy()
})

test('deep link: /pagos vuelve a /pagar con parámetro de retorno', async () => {
  await render(<RetornoPagos />)
  expect(router.dismissTo).toHaveBeenCalledWith({ pathname: '/pagar', params: { retorno: expect.any(String) } })
})

test('llegada con retorno recarga las opciones', async () => {
  servir()
  params.current = { retorno: '1' }
  await render(<Pagar />)
  await screen.findByTestId('pagar')
  expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/pagos/opciones')).length).toBeGreaterThanOrEqual(2)
})

test('al volver de Stripe sin cuotas pendientes lleva al domicilio', async () => {
  servir({ cuotas: [] })
  params.current = { retorno: '1' }
  await render(<Pagar />)
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/domicilio'))
})

test('"Volver" sin historial (PWA recargada) lleva al domicilio', async () => {
  servir()
  router.canGoBack.mockReturnValueOnce(false)
  await render(<Pagar />)
  await screen.findByTestId('pagar')
  fireEvent.press(screen.getByText('Volver'))
  expect(router.replace).toHaveBeenCalledWith('/domicilio')
  expect(router.back).not.toHaveBeenCalled()
})
