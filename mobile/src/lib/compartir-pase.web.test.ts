import { captureRef } from 'react-native-view-shot'
import { compartirPase } from './compartir-pase.web'
import { definirGlobal } from './test-web'

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const tarjeta = { current: {} }
const opciones = (obtenerEnlace = jest.fn(async () => 'https://weadmi.com/p/abc')) => ({
  titulo: 'Pase para Ana',
  nombre: 'pase-1.png',
  obtenerEnlace,
})
const nav = navigator as unknown as { share?: jest.Mock; canShare?: jest.Mock }

beforeEach(() => {
  ;(captureRef as jest.Mock).mockResolvedValue(PNG)
  global.fetch = jest.fn(async () => ({ blob: async () => new Blob(['x'], { type: 'image/png' }) })) as unknown as typeof fetch
  delete nav.share
  delete nav.canShare
  URL.createObjectURL = jest.fn(() => 'blob:x')
  URL.revokeObjectURL = jest.fn()
  enlace.click.mockClear()
})

const enlace = { href: '', download: '', click: jest.fn(), remove: jest.fn() }
definirGlobal('document', { createElement: () => enlace, body: { appendChild: jest.fn() } })

test('con archivos: comparte la imagen de la tarjeta', async () => {
  nav.canShare = jest.fn(() => true)
  nav.share = jest.fn(async () => {})
  const o = opciones()
  await compartirPase(tarjeta, o)
  expect(captureRef).toHaveBeenCalledWith(tarjeta, expect.objectContaining({ format: 'png', result: 'data-uri' }))
  const datos = nav.share.mock.calls[0][0]
  expect(datos.files[0].name).toBe('pase-1.png')
  expect(o.obtenerEnlace).not.toHaveBeenCalled()
})

test('sin archivos: comparte el enlace público', async () => {
  nav.canShare = jest.fn(() => false)
  nav.share = jest.fn(async () => {})
  await compartirPase(tarjeta, opciones())
  expect(nav.share).toHaveBeenCalledWith(expect.objectContaining({ url: 'https://weadmi.com/p/abc' }))
})

test('sin navigator.share: descarga la imagen', async () => {
  await compartirPase(tarjeta, opciones())
  expect(enlace.download).toBe('pase-1.png')
  expect(enlace.click).toHaveBeenCalled()
})

test('cancelar el menú no es error', async () => {
  nav.canShare = jest.fn(() => false)
  nav.share = jest.fn(async () => {
    throw Object.assign(new Error('cancel'), { name: 'AbortError' })
  })
  await expect(compartirPase(tarjeta, opciones())).resolves.toBeUndefined()
})
