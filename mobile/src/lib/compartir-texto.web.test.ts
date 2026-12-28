import { compartirTexto } from './compartir-texto.web'

const nav = navigator as unknown as { share?: jest.Mock }
beforeEach(() => {
  delete nav.share
})

test('usa navigator.share con el texto', async () => {
  nav.share = jest.fn(async () => {})
  await compartirTexto('Teléfono: 1')
  expect(nav.share).toHaveBeenCalledWith({ text: 'Teléfono: 1' })
})

test('cancelar no es error', async () => {
  nav.share = jest.fn(async () => {
    throw Object.assign(new Error('x'), { name: 'AbortError' })
  })
  await expect(compartirTexto('a')).resolves.toBeUndefined()
})

test('sin navigator.share ⇒ error para que la pantalla sugiera copiar', async () => {
  await expect(compartirTexto('a')).rejects.toThrow()
})
