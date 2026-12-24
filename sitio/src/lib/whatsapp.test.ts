import { test } from 'node:test'
import assert from 'node:assert/strict'
import { enlaceWhatsApp, MENSAJE_DEMO, WHATSAPP_NUMERO } from './whatsapp.ts'

test('por omisión arma el enlace de demo con el número y el mensaje codificado', () => {
  assert.equal(WHATSAPP_NUMERO, '526141370316')
  assert.equal(MENSAJE_DEMO, 'Hola, me interesa una demo de WEADMI para mi fraccionamiento.')
  assert.equal(
    enlaceWhatsApp(),
    'https://wa.me/526141370316?text=' + encodeURIComponent('Hola, me interesa una demo de WEADMI para mi fraccionamiento.'),
  )
})

test('con un mensaje propio lo codifica sin espacios ni acentos sueltos', () => {
  const url = enlaceWhatsApp('¿Cuánto cuesta para 300 casas?')
  assert.ok(url.includes(encodeURIComponent('¿Cuánto cuesta para 300 casas?')))
  assert.ok(!url.includes(' '))
  assert.ok(!/[¿á]/.test(url))
})
