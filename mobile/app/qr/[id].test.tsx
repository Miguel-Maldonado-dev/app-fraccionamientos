import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import * as Sharing from 'expo-sharing'
import { Alert } from 'react-native'
import { supabase } from '../../src/lib/supabase'
import { params, router } from '../../src/lib/test-router'
import { pase } from '../../src/lib/test-qr'
import { respuesta, sesion } from '../../src/lib/test-utils'
import PaseQr from './[id]'

jest.mock('../../src/lib/supabase')
jest.mock('expo-router', () => require('../../src/lib/test-router').mockRouter)
jest.mock('../../src/sesion', () => require('../../src/lib/test-qr').mockSesion)
const auth = supabase.auth as unknown as Record<string, jest.Mock>
const fetchMock = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
  auth.getSession.mockResolvedValue(sesion('t'))
  params.current = { id: 'q1' }
  fetchMock.mockResolvedValue(respuesta(200, { habilitado: true, pases: [pase()] }))
})

test('muestra el QR con el código, nombre, usos y domicilio', async () => {
  await render(<PaseQr />)
  expect((await screen.findByTestId('qr-valor')).props.children).toBe('123456789')
  expect(screen.getByText('Juan')).toBeTruthy()
  expect(screen.getByText('2 usos')).toBeTruthy()
  expect(screen.getByText('Activo')).toBeTruthy()
  expect(screen.getByText('Calle Demo 1')).toBeTruthy()
})

test('Compartir captura la tarjeta y abre shareAsync', async () => {
  await render(<PaseQr />)
  await fireEvent.press(await screen.findByTestId('compartir'))
  await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled())
  const [uri, opciones] = (Sharing.shareAsync as jest.Mock).mock.calls[0]
  expect(uri).toBe('file:///cache/pase.png')
  expect(opciones.dialogTitle).toMatch(/^Pase para Juan, válido del .+ al .+$/)
})

test('Revocar confirma y luego llama a DELETE', async () => {
  const alerta = jest.spyOn(Alert, 'alert')
  await render(<PaseQr />)
  await fireEvent.press(await screen.findByTestId('revocar'))
  expect(fetchMock).toHaveBeenCalledTimes(1)
  const botones = alerta.mock.calls[0][2]!
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
  await botones.find((b) => b.text === 'Revocar')!.onPress!()
  const [url, init] = fetchMock.mock.calls[1]
  expect(url).toMatch(/\/api\/app\/domicilios\/12\/qr\/q1$/)
  expect(init.method).toBe('DELETE')
  expect(router.back).toHaveBeenCalled()
})

describe('Copiar enlace', () => {
  test('copia la URL y muestra el aviso', async () => {
    const Clipboard = require('expo-clipboard')
    await render(<PaseQr />)
    await screen.findByTestId('copiar-enlace')
    fetchMock.mockResolvedValueOnce(respuesta(200, { url: 'https://app.test/pase/abc' }))
    await fireEvent.press(screen.getByTestId('copiar-enlace'))
    expect(await screen.findByText('Enlace copiado')).toBeTruthy()
    expect(Clipboard.setStringAsync).toHaveBeenCalledWith('https://app.test/pase/abc')
    const [url, init] = fetchMock.mock.calls[1]
    expect(url).toMatch(/\/api\/app\/domicilios\/12\/qr\/q1\/enlace$/)
    expect(init.method).toBe('POST')
  })

  test('no aparece con el pase vencido', async () => {
    fetchMock.mockResolvedValue(respuesta(200, { habilitado: true, pases: [pase({ status: 'expired' })] }))
    await render(<PaseQr />)
    await screen.findByTestId('compartir')
    expect(screen.queryByTestId('copiar-enlace')).toBeNull()
  })

  test('ante un error muestra el mensaje', async () => {
    await render(<PaseQr />)
    await screen.findByTestId('copiar-enlace')
    fetchMock.mockResolvedValueOnce(respuesta(409, { error: 'El pase ya venció' }))
    await fireEvent.press(screen.getByTestId('copiar-enlace'))
    expect(await screen.findByText('El pase ya venció')).toBeTruthy()
    expect(screen.queryByText('Enlace copiado')).toBeNull()
  })
})
