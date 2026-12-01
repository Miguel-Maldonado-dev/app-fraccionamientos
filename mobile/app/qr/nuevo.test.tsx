import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { supabase } from '../../src/lib/supabase'
import { router } from '../../src/lib/test-router'
import { fechaHora } from '../../src/lib/qr'
import { pase } from '../../src/lib/test-qr'
import { respuesta, sesion } from '../../src/lib/test-utils'
import NuevoPase from './nuevo'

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

const llave = (i: number) => new Headers(fetchMock.mock.calls[i][1].headers).get('X-Idempotency-Key')

test('valores por omisión: hoy hasta las 23:59 y 1 uso', async () => {
  await render(<NuevoPase />)
  const hasta: Date = screen.getByTestId('hasta').props.value
  expect([hasta.getHours(), hasta.getMinutes()]).toEqual([23, 59])
  expect(hasta.toDateString()).toBe(new Date().toDateString())
  expect(screen.getByTestId('usos').props.value).toBe('1')
})

test('valida antes de enviar', async () => {
  await render(<NuevoPase />)
  await fireEvent.press(screen.getByTestId('crear'))
  expect(screen.getByText('Escribe el nombre del pase')).toBeTruthy()
  await fireEvent.changeText(screen.getByTestId('nombre'), 'Juan')
  await fireEvent.changeText(screen.getByTestId('usos'), '101')
  await fireEvent.press(screen.getByTestId('crear'))
  expect(screen.getByText('Los usos deben ser de 1 a 5')).toBeTruthy()
  await fireEvent.changeText(screen.getByTestId('usos'), '1')
  await fireEvent(screen.getByTestId('desde'), 'onChange', { type: 'set' }, new Date(2099, 10, 28, 10, 0))
  await fireEvent(screen.getByTestId('hasta'), 'onChange', { type: 'set' }, new Date(2099, 10, 28, 9, 0))
  await fireEvent.press(screen.getByTestId('crear'))
  expect(screen.getByText('"Hasta" debe ser posterior a "Desde"')).toBeTruthy()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('503: muestra el mensaje, no navega y el reintento usa la misma llave', async () => {
  const msg = 'No se pudo conectar con el sistema de acceso, intenta de nuevo'
  fetchMock.mockResolvedValueOnce(respuesta(503, { error: msg })).mockResolvedValueOnce(respuesta(200, pase({ id: 'nuevo' })))
  await render(<NuevoPase />)
  await fireEvent.changeText(screen.getByTestId('nombre'), ' Juan ')
  await fireEvent(screen.getByTestId('desde'), 'onChange', { type: 'set' }, new Date(2099, 10, 28, 10, 0))
  await fireEvent(screen.getByTestId('hasta'), 'onChange', { type: 'set' }, new Date(2099, 10, 28, 23, 59))
  await fireEvent.changeText(screen.getByTestId('usos'), '3')
  await fireEvent.press(screen.getByTestId('crear'))
  expect(await screen.findByText(msg)).toBeTruthy()
  expect(router.push).not.toHaveBeenCalled()

  await fireEvent.press(screen.getByTestId('crear'))
  await screen.findByTestId('crear')
  expect(fetchMock).toHaveBeenCalledTimes(2)
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toMatch(/\/api\/app\/domicilios\/12\/qr$/)
  expect(init.method).toBe('POST')
  const cuerpo = JSON.parse(init.body)
  expect(cuerpo).toMatchObject({ label: 'Juan', max_uses: 3 })
  expect(cuerpo.valid_from).toMatch(/^2099-11-28T10:00:00[+-]\d{2}:\d{2}$/)
  expect(llave(0)).toMatch(/^[0-9a-f-]{36}$/)
  expect(llave(1)).toBe(llave(0))
  expect(router.back).toHaveBeenCalled()
  expect(router.push).toHaveBeenCalledWith({ pathname: '/qr/[id]', params: { id: 'nuevo' } })
})

test('doble toque inmediato envía una sola vez', async () => {
  let resolver: (r: Response) => void = () => {}
  fetchMock.mockReturnValueOnce(new Promise<Response>((r) => (resolver = r)))
  await render(<NuevoPase />)
  await fireEvent.changeText(screen.getByTestId('nombre'), 'Juan')
  const boton = screen.getByTestId('crear')
  await act(async () => {
    fireEvent.press(boton)
    fireEvent.press(boton)
  })
  await act(async () => resolver(respuesta(200, pase({ id: 'x' }))))
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

test('Hasta en el pasado se rechaza y el selector tiene mínimo', async () => {
  await render(<NuevoPase />)
  expect(screen.getByTestId('hasta').props.minimumDate).toBeInstanceOf(Date)
  await fireEvent.changeText(screen.getByTestId('nombre'), 'Juan')
  await fireEvent(screen.getByTestId('desde'), 'onChange', { type: 'set' }, new Date(2020, 0, 1, 8, 0))
  await fireEvent(screen.getByTestId('hasta'), 'onChange', { type: 'set' }, new Date(2020, 0, 1, 9, 0))
  await fireEvent.press(screen.getByTestId('crear'))
  expect(screen.getByText('La vigencia debe terminar después de ahora')).toBeTruthy()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('Android: abre fecha y luego hora y combina ambas', async () => {
  const { Platform } = require('react-native')
  const { DateTimePickerAndroid } = require('@react-native-community/datetimepicker')
  const os = Platform.OS
  Platform.OS = 'android'
  try {
    await render(<NuevoPase />)
    await fireEvent.press(screen.getByTestId('desde'))
    const fecha = DateTimePickerAndroid.open.mock.calls[0][0]
    expect(fecha.mode).toBe('date')
    await fecha.onChange({ type: 'set' }, new Date(2026, 11, 1, 0, 0))
    const hora = DateTimePickerAndroid.open.mock.calls[1][0]
    expect(hora.mode).toBe('time')
    await act(async () => hora.onChange({ type: 'set' }, new Date(2000, 0, 1, 8, 30)))
    expect(screen.getByTestId('desde-texto').props.children).toBe(fechaHora(new Date(2026, 11, 1, 8, 30)))
  } finally {
    Platform.OS = os
  }
})
