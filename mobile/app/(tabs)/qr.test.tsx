import { fireEvent, render, screen } from '@testing-library/react-native'
import { supabase } from '../../src/lib/supabase'
import { router } from '../../src/lib/test-router'
import { pase } from '../../src/lib/test-qr'
import { respuesta, sesion } from '../../src/lib/test-utils'
import Qr from './qr'

jest.mock('../../src/lib/supabase')
jest.mock('expo-router', () => require('../../src/lib/test-router').mockRouter)
jest.mock('../../src/sesion', () => require('../../src/lib/test-qr').mockSesion)
const auth = supabase.auth as unknown as Record<string, jest.Mock>
const fetchMock = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
  auth.getSession.mockResolvedValue(sesion('t'))
})

test('separa activos/pendientes de vencidos y abre el modal', async () => {
  fetchMock.mockResolvedValue(
    respuesta(200, {
      habilitado: true,
      pases: [pase({ id: 'a', label: 'Juan' }), pase({ id: 'p', label: 'Pedro', status: 'pending' }), pase({ id: 'v', label: 'Luis', status: 'expired' }), pase({ id: 'r', label: 'Rita', status: 'revoked' as never })],
    }),
  )
  await render(<Qr />)
  expect(await screen.findByText('Juan')).toBeTruthy()
  expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/app\/domicilios\/12\/qr$/)
  expect(screen.getByText('Activos y pendientes')).toBeTruthy()
  expect(screen.getByText('Pedro')).toBeTruthy()
  expect(screen.getByText('Vencidos')).toBeTruthy()
  expect(screen.getByText('Luis')).toBeTruthy()
  expect(screen.getByText('Rita')).toBeTruthy()
  expect(screen.getAllByText(/· 2 usos$/).length).toBe(4)
  await fireEvent.press(screen.getByTestId('nuevo-pase'))
  expect(router.push).toHaveBeenCalledWith('/qr/nuevo')
  await fireEvent.press(screen.getByTestId('pase-v'))
  expect(router.push).toHaveBeenCalledWith({ pathname: '/qr/[id]', params: { id: 'v' } })
})

test('no habilitado: muestra el motivo y oculta "Nuevo pase"', async () => {
  fetchMock.mockResolvedValue(respuesta(200, { habilitado: false, motivo: 'inactivo', pases: [] }))
  await render(<Qr />)
  expect(await screen.findByText('La generación de pases no está disponible para tu domicilio')).toBeTruthy()
  expect(screen.queryByTestId('nuevo-pase')).toBeNull()
  expect(screen.getByText('Sin pases activos.')).toBeTruthy()
})

test('sin instalación: texto de acceso no listo', async () => {
  fetchMock.mockResolvedValue(respuesta(200, { habilitado: false, motivo: 'sin_titular', pases: [] }))
  await render(<Qr />)
  expect(await screen.findByText('El acceso de tu domicilio aún no está listo')).toBeTruthy()
})
