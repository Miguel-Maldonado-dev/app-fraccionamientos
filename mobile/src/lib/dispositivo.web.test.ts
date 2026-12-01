import { _reiniciarDeviceId, obtenerDeviceId } from './dispositivo.web'
import { definirGlobal, memoriaStorage } from './test-web'

jest.mock('./almacen', () => jest.requireActual('./almacen.web'))

beforeEach(() => {
  definirGlobal('localStorage', memoriaStorage())
  _reiniciarDeviceId()
})

test('genera un UUID v4 una vez y lo reutiliza tras recargar', async () => {
  const id = await obtenerDeviceId()
  expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  expect(localStorage.getItem('weadmi.device_id')).toBe(id)
  _reiniciarDeviceId()
  expect(await obtenerDeviceId()).toBe(id)
})

test('datos del navegador borrados: dispositivo nuevo', async () => {
  const id = await obtenerDeviceId()
  localStorage.clear()
  _reiniciarDeviceId()
  expect(await obtenerDeviceId()).not.toBe(id)
})
