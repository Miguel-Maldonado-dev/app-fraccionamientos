import { render, screen } from '@testing-library/react'

const cargar = vi.fn()
vi.mock('next/server', () => ({ connection: vi.fn().mockResolvedValue(undefined) }))
vi.mock('@/features/qr/publico', () => ({
  cargarPasePublico: (...a: unknown[]) => cargar(...a),
  MSG_NO_DISPONIBLE: 'Este pase ya no está disponible',
  MSG_FALLO: 'No se pudo cargar el pase, intenta de nuevo más tarde',
}))

import Page, { metadata } from './page'

const params = Promise.resolve({ token: 'AbCdEfGh12345678' })

test('metadata: título y noindex', () => {
  expect(metadata.title).toBe('Pase de visita — WEADMI')
  expect(metadata.robots).toEqual({ index: false, follow: false })
})

test('no disponible', async () => {
  cargar.mockResolvedValue({ tipo: 'no_disponible' })
  render(await Page({ params }))
  expect(screen.getByRole('alert')).toHaveTextContent('Este pase ya no está disponible')
})

test('error de access-core', async () => {
  cargar.mockResolvedValue({ tipo: 'error' })
  render(await Page({ params }))
  expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar el pase')
})

test('pase válido: nombre, domicilio y QR', async () => {
  cargar.mockResolvedValue({
    tipo: 'ok',
    pase: {
      nombre: 'Juan Visitante',
      desde: '2026-11-27T16:00:00Z',
      hasta: '2026-11-28T16:00:00Z',
      maxUsos: 1,
      estado: 'active',
      direccion: 'Calle 1',
      fraccionamiento: 'Lago',
      svg: '<svg data-x="qr"></svg>',
    },
  })
  render(await Page({ params }))
  expect(cargar).toHaveBeenCalledWith('AbCdEfGh12345678')
  expect(screen.getByRole('heading', { name: 'Juan Visitante' })).toBeInTheDocument()
  expect(screen.getByText('Calle 1')).toBeInTheDocument()
  expect(screen.getByText('Lago')).toBeInTheDocument()
  expect(screen.getByText('1 uso')).toBeInTheDocument()
  expect(screen.getByText('Activo')).toBeInTheDocument()
  expect(screen.getByTestId('qr-svg').querySelector('svg')).not.toBeNull()
  expect(screen.getByText('27 nov 2026')).toBeInTheDocument()
})
