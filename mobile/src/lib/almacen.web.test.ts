import { almacen, almacenFragmentado } from './almacen.web'
import { definirGlobal, memoriaStorage } from './test-web'

beforeEach(() => definirGlobal('localStorage', memoriaStorage()))

test('guarda, lee y borra en localStorage', async () => {
  expect(await almacen.getItem('k')).toBeNull()
  await almacen.setItem('k', 'v')
  expect(localStorage.getItem('k')).toBe('v')
  expect(await almacen.getItem('k')).toBe('v')
  await almacen.removeItem('k')
  expect(await almacen.getItem('k')).toBeNull()
})

test('fragmentado: misma interfaz y valores grandes completos (la sesión sobrevive a recargar)', async () => {
  const valor = 'x'.repeat(2500) + 'ñ'.repeat(2600)
  await almacenFragmentado.setItem('sb-auth', valor)
  expect(localStorage.getItem('sb-auth')).toBe(valor)
  expect(await almacenFragmentado.getItem('sb-auth')).toBe(valor)
  await almacenFragmentado.removeItem('sb-auth')
  expect(await almacenFragmentado.getItem('sb-auth')).toBeNull()
})
