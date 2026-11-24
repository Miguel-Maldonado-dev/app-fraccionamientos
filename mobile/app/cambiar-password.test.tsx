import { fireEvent, render, screen } from '@testing-library/react-native'
import { AparienciaProvider } from '../src/lib/apariencia'
import { supabase } from '../src/lib/supabase'
import { respuesta, sesion } from '../src/lib/test-utils'
import { SesionProvider } from '../src/sesion'
import TabsLayout from './(tabs)/_layout'
import CambiarPassword from './cambiar-password'
import Login from './login'

jest.mock('../src/lib/supabase')
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native')
  return { useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: View }
})
const mockReplace = jest.fn()
jest.mock('expo-router', () => {
  const { Text: T } = require('react-native')
  const Tabs = () => <T>pestañas</T>
  Tabs.Screen = () => null
  return {
    Redirect: ({ href }: { href: string }) => <T>{`redirige:${href}`}</T>,
    useRouter: () => ({ replace: mockReplace, push: jest.fn(), back: jest.fn() }),
    Tabs,
  }
})
const auth = supabase.auth as unknown as Record<string, jest.Mock>
const fetchMock = jest.fn()
const CAMBIAR = () => respuesta(403, { error: 'Debes cambiar tu contraseña', codigo: 'cambiar_password' })
const YO = { telefono: '3300000001', domicilios: [{ id: 1, direccion: 'Calle 1', fraccionamiento: 'F', es_principal: true, nombre: 'Ana' }] }

const montar = (ui: React.ReactElement) =>
  render(
    <AparienciaProvider>
      <SesionProvider>{ui}</SesionProvider>
    </AparienciaProvider>,
  )

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
  auth.getSession.mockResolvedValue(sesion('t'))
})

test('login con cuenta marcada ⇒ va a "Crea tu contraseña" sin cerrar sesión', async () => {
  auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null })
  auth.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 't' } }, error: null })
  auth.onAuthStateChange.mockImplementation((cb: (e: string, s: unknown) => void) => {
    setTimeout(() => cb('SIGNED_IN', { access_token: 't' }), 0)
    return { data: { subscription: { unsubscribe: jest.fn() } } }
  })
  fetchMock.mockImplementation(async () => CAMBIAR())
  await montar(<Login />)
  await fireEvent.changeText(await screen.findByTestId('telefono'), '3300000001')
  await fireEvent.changeText(screen.getByTestId('password'), 'Temporal23')
  await fireEvent.press(screen.getByTestId('entrar'))
  expect(await screen.findByText('redirige:/cambiar-password')).toBeTruthy()
  expect(auth.signOut).not.toHaveBeenCalled()
})

test('las pestañas quedan bloqueadas mientras la cuenta esté marcada', async () => {
  fetchMock.mockImplementation(async () => CAMBIAR())
  await montar(<TabsLayout />)
  expect(await screen.findByText('redirige:/cambiar-password')).toBeTruthy()
  expect(screen.queryByText('pestañas')).toBeNull()
})

test('cuenta sin marca entra normal a las pestañas', async () => {
  fetchMock.mockResolvedValue(respuesta(200, YO))
  await montar(<TabsLayout />)
  expect(await screen.findByText('pestañas')).toBeTruthy()
})

async function llenar(nueva: string, confirmar = nueva) {
  await fireEvent.changeText(screen.getByTestId('nueva'), nueva)
  await fireEvent.changeText(screen.getByTestId('confirmar'), confirmar)
  await fireEvent.press(screen.getByTestId('guardar'))
}

test('muestra "Crea tu contraseña" y valida antes de llamar', async () => {
  fetchMock.mockImplementation(async () => CAMBIAR())
  await montar(<CambiarPassword />)
  expect(await screen.findByText('Crea tu contraseña')).toBeTruthy()
  fetchMock.mockClear()
  expect(screen.queryByTestId('actual')).toBeNull()
  await llenar('corta')
  expect(screen.getByText('La contraseña debe tener al menos 8 caracteres')).toBeTruthy()
  await llenar('nuevaClave1', 'otra')
  expect(screen.getByText('Las contraseñas no coinciden')).toBeTruthy()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('guardar llama al endpoint, recarga /yo y entra a la app', async () => {
  fetchMock.mockResolvedValueOnce(CAMBIAR())
  await montar(<CambiarPassword />)
  await screen.findByText('Crea tu contraseña')
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(respuesta(200, YO))
  await llenar('nuevaClave1')
  await screen.findByText('redirige:/')
  const [url, init] = fetchMock.mock.calls[1]
  expect(url).toMatch(/\/api\/app\/password$/)
  expect(init.method).toBe('POST')
  expect(JSON.parse(init.body)).toEqual({ nueva: 'nuevaClave1' })
  expect(fetchMock.mock.calls[2][0]).toMatch(/\/api\/app\/yo$/)
})

test('error del servidor se muestra', async () => {
  fetchMock.mockResolvedValueOnce(CAMBIAR())
  await montar(<CambiarPassword />)
  await screen.findByText('Crea tu contraseña')
  fetchMock.mockResolvedValueOnce(respuesta(400, { error: 'La nueva contraseña debe ser distinta de la temporal' }))
  await llenar('Temporal23')
  expect(await screen.findByText('La nueva contraseña debe ser distinta de la temporal')).toBeTruthy()
})

test('tras cambiarla vuelve a iniciar sesión con la nueva (Supabase cierra las sesiones de la cuenta)', async () => {
  auth.getSession.mockResolvedValue({
    data: { session: { access_token: 't', user: { email: '6141234567@auth.internal' } } },
    error: null,
  })
  auth.signInWithPassword.mockResolvedValue({ data: { session: { access_token: 'n' } }, error: null })
  fetchMock.mockResolvedValueOnce(CAMBIAR())
  await montar(<CambiarPassword />)
  await screen.findByText('Crea tu contraseña')
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 })).mockResolvedValueOnce(respuesta(200, YO))
  await llenar('nuevaClave1')
  await screen.findByText('redirige:/')
  expect(auth.signInWithPassword).toHaveBeenCalledWith({ email: '6141234567@auth.internal', password: 'nuevaClave1' })
})

