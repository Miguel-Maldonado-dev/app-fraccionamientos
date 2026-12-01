import { isoLocal, mensajeMotivo, validarPase, vigenciaCorta } from './qr'

jest.mock('./supabase')

const base = { nombre: 'Juan', desde: new Date(2026, 10, 27, 10, 0), hasta: new Date(2026, 10, 27, 23, 59), usos: '1' }

test('isoLocal conserva el desfase local (no Z)', () => {
  const d = new Date(2026, 10, 27, 23, 59)
  const s = isoLocal(d)
  expect(s).toMatch(/^2026-11-27T23:59:00[+-]\d{2}:\d{2}$/)
  expect(new Date(s).getTime()).toBe(d.getTime())
})

test('validación: nombre vacío, Hasta antes de Desde, usos 0 o 101', () => {
  expect(validarPase({ ...base, nombre: '  ' }, base.desde)).toEqual({ error: 'Escribe el nombre del pase' })
  expect(validarPase({ ...base, hasta: new Date(2026, 10, 27, 9, 0) }, base.desde)).toEqual({ error: '"Hasta" debe ser posterior a "Desde"' })
  expect(validarPase({ ...base, usos: '0' }, base.desde)).toEqual({ error: 'Los usos deben ser de 1 a 5' })
  expect(validarPase({ ...base, usos: '6' }, base.desde)).toEqual({ error: 'Los usos deben ser de 1 a 5' })
  const ok = validarPase({ ...base, nombre: ' Juan ', usos: '5' }, base.desde)
  expect('datos' in ok && ok.datos.label).toBe('Juan')
  expect('datos' in ok && ok.datos.max_uses).toBe(5)
})

test('rechaza Hasta en el pasado', () => {
  const ahora = new Date(2026, 10, 28, 0, 0)
  expect(validarPase(base, ahora)).toEqual({ error: 'La vigencia debe terminar después de ahora' })
  expect('datos' in validarPase(base, new Date(2026, 10, 27, 12, 0))).toBe(true)
})

test('motivos sin instalación o titular usan el mismo texto', () => {
  expect(mensajeMotivo('sin_instalacion')).toBe('El acceso de tu domicilio aún no está listo')
  expect(mensajeMotivo('sin_titular')).toBe('El acceso de tu domicilio aún no está listo')
  expect(mensajeMotivo('medio')).toBe('La generación de pases no está disponible para tu domicilio')
})

test('vigenciaCorta: mismo día y días distintos', () => {
  const mismo = { valid_from: new Date(2026, 10, 27, 9, 0).toISOString(), valid_until: new Date(2026, 10, 27, 23, 59).toISOString() }
  expect(vigenciaCorta(mismo)).toMatch(/^27 nov, 9:00 a 23:59$/)
  const otro = { valid_from: new Date(2026, 10, 27, 9, 0).toISOString(), valid_until: new Date(2026, 10, 28, 18, 5).toISOString() }
  expect(vigenciaCorta(otro)).toMatch(/^27 nov 9:00 – 28 nov 18:05$/)
})
