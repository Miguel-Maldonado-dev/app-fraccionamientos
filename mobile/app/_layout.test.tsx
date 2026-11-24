import { render, screen, waitFor } from '@testing-library/react-native'
import { supabase } from '../src/lib/supabase'
import { respuesta, sesion } from '../src/lib/test-utils'
import RootLayout from './_layout'

jest.mock('../src/lib/supabase')
jest.mock('expo-font', () => ({ useFonts: () => [true] }))
jest.mock('@expo-google-fonts/inter', () => ({}))
jest.mock('@expo-google-fonts/sora', () => ({}))
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
}))
jest.mock('expo-status-bar', () => ({ StatusBar: () => null }))
const mockReplace = jest.fn()
const mockSegmentos: { current: string[] } = { current: [] }
jest.mock('expo-router', () => {
  const { Text } = require('react-native')
  const tema = { dark: false, colors: {}, fonts: {} }
  return {
    Stack: () => <Text>pila</Text>,
    ThemeProvider: ({ children }: { children: React.ReactNode }) => children,
    DarkTheme: tema,
    DefaultTheme: tema,
    useSegments: () => mockSegmentos.current,
    useRouter: () => ({ replace: mockReplace, push: jest.fn(), back: jest.fn() }),
  }
})
const auth = supabase.auth as unknown as Record<string, jest.Mock>
const fetchMock = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
  auth.getSession.mockResolvedValue(sesion('t'))
})

test.each([['residentes', 'agregar'], ['recibo', '5'], ['(tabs)']])(
  'cuenta marcada en /%s ⇒ va a cambiar-password',
  async (...segmentos) => {
    mockSegmentos.current = segmentos.filter(Boolean)
    fetchMock.mockImplementation(async () =>
      respuesta(403, { error: 'Debes cambiar tu contraseña', codigo: 'cambiar_password' }),
    )
    await render(<RootLayout />)
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/cambiar-password'))
    expect(screen.queryByText('Debes cambiar tu contraseña')).toBeNull()
  },
)

test('ya en cambiar-password no vuelve a redirigir', async () => {
  mockSegmentos.current = ['cambiar-password']
  fetchMock.mockImplementation(async () => respuesta(403, { error: 'x', codigo: 'cambiar_password' }))
  await render(<RootLayout />)
  await screen.findByText('pila')
  await new Promise((r) => setTimeout(r, 20))
  expect(mockReplace).not.toHaveBeenCalled()
})

test('cuenta sin marca no redirige', async () => {
  mockSegmentos.current = ['residentes', 'agregar']
  fetchMock.mockImplementation(async () => respuesta(200, { telefono: '3300000001', domicilios: [] }))
  await render(<RootLayout />)
  await screen.findByText('pila')
  await new Promise((r) => setTimeout(r, 20))
  expect(mockReplace).not.toHaveBeenCalled()
})
