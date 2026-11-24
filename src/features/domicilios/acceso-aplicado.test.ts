import { expect, test } from 'vitest'
import { accesoAplicado } from './acceso-aplicado'

const perfiles = { corriente: 'p-ok', moroso: 'p-mal' }

test('perfil al corriente ⇒ Activo; moroso ⇒ Inactivo', () => {
  expect(accesoAplicado('p-ok', perfiles)).toBe('Activo')
  expect(accesoAplicado('p-mal', perfiles)).toBe('Inactivo')
})

test('sin perfil, sin tipo de cuota o perfil distinto ⇒ Sin sincronizar', () => {
  expect(accesoAplicado(null, perfiles)).toBe('Sin sincronizar')
  expect(accesoAplicado('p-ok', undefined)).toBe('Sin sincronizar')
  expect(accesoAplicado('otro', perfiles)).toBe('Sin sincronizar')
})
