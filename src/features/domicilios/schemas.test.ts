import { describe, expect, test } from 'vitest'
import { cuentaServicioSchema, domicilioSchema } from './schemas'

const base = { direccion: 'Calle 1', fechaAlta: '2026-01-01' }

describe('domicilioSchema', () => {
  test('recorta y pasa la dirección a mayúsculas', () => {
    expect(domicilioSchema.parse({ ...base, direccion: ' calle 1 ' }).direccion).toBe('CALLE 1')
  })
  test('rechaza dirección vacía', () => {
    expect(domicilioSchema.safeParse({ ...base, direccion: '  ' }).success).toBe(false)
  })
  test('rechaza fecha con formato inválido', () => {
    expect(domicilioSchema.safeParse({ ...base, fechaAlta: '2026/01/01' }).success).toBe(false)
  })
  test('convierte conceptoId a número', () => {
    expect(domicilioSchema.parse({ ...base, conceptoId: '2' }).conceptoId).toBe(2)
  })
})

describe('cuentaServicioSchema', () => {
  const ok = { nombre: ' Basura ', perfilId: '3f2b1c0e-8a4d-4c1b-9d5e-6a7b8c9d0e1f', perfilNombre: 'Servicios' }
  test('recorta el nombre', () => {
    expect(cuentaServicioSchema.parse(ok).nombre).toBe('Basura')
  })
  test('rechaza nombre vacío', () => {
    expect(cuentaServicioSchema.safeParse({ ...ok, nombre: '  ' }).success).toBe(false)
  })
  test('rechaza perfil que no es uuid', () => {
    expect(cuentaServicioSchema.safeParse({ ...ok, perfilId: 'abc' }).success).toBe(false)
  })
  test('rechaza nombre de perfil vacío y nombres de más de 120', () => {
    expect(cuentaServicioSchema.safeParse({ ...ok, perfilNombre: '' }).success).toBe(false)
    expect(cuentaServicioSchema.safeParse({ ...ok, nombre: 'a'.repeat(121) }).success).toBe(false)
  })
})
