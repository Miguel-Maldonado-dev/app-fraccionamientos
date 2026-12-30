import { fireEvent, render, screen } from '@testing-library/react-native'
import { supabase } from '../../src/lib/supabase'
import { respuesta, sesion, tablas } from '../../src/lib/test-utils'
import { SesionProvider } from '../../src/sesion'
import Accesos from './accesos'

jest.mock('../../src/lib/supabase')
const auth = supabase.auth as unknown as Record<string, jest.Mock>
const from = supabase.from as unknown as jest.Mock
const rpc = supabase.rpc as unknown as jest.Mock
const fetchMock = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  global.fetch = fetchMock as unknown as typeof fetch
  auth.getSession.mockResolvedValue(sesion('t'))
  rpc.mockResolvedValue({ data: [], error: null })
  fetchMock.mockResolvedValue(
    respuesta(200, {
      telefono: '3300000001',
      domicilios: [{ id: 12, direccion: 'Calle Demo 1', fraccionamiento: 'Fracc Demo', es_principal: false, nombre: 'Ana' }],
    }),
  )
})

test('muestra tarjetas, controles, PIN oculto y teléfonos del domicilio', async () => {
  rpc.mockResolvedValue({ data: ['tarjeta', 'control', 'pin', 'telefono'], error: null })
  from.mockImplementation(
    tablas({
      tarjetas_acceso: [{ id: 1, numero: '0012345', descripcion: 'Auto rojo' }],
      controles_acceso: [{ id: 2, control_id: 'C-99', descripcion: 'Control cochera' }],
      pines_acceso: [{ pin: '4839' }],
      telefonos_acceso: [{ id: 3, telefono: '3311112222' }],
    }),
  )
  await render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )
  expect(await screen.findByText('0012345')).toBeTruthy()
  expect(screen.getByText('Auto rojo')).toBeTruthy()
  expect(screen.getByText('Control cochera')).toBeTruthy()
  expect(screen.getByText('33 1111 2222')).toBeTruthy()
  expect(screen.getByTestId('pin-accesos').props.children).toBe('••••')
  await fireEvent.press(screen.getByLabelText('Mostrar PIN'))
  expect(screen.getByTestId('pin-accesos').props.children).toBe('4839')
  const tablasPedidas = from.mock.calls.map(([t]) => t)
  expect(tablasPedidas).toEqual(
    expect.arrayContaining(['tarjetas_acceso', 'controles_acceso', 'pines_acceso', 'telefonos_acceso']),
  )
  expect(tablasPedidas).not.toContain('domicilio_concepto')
  expect(tablasPedidas).not.toContain('concepto_pago_acceso')
  from.mock.calls.forEach((_, i) => {
    expect(from.mock.results[i].value.eq).toHaveBeenCalledWith('domicilio_id', 12)
  })
  expect(rpc).toHaveBeenCalledWith('medios_domicilio', { p_domicilio_id: 12 })
})

test('solo muestra los medios del tipo de cuota', async () => {
  rpc.mockResolvedValue({ data: ['tarjeta'], error: null })
  from.mockImplementation(
    tablas({
      tarjetas_acceso: [{ id: 1, numero: '0012345', descripcion: null }],
      pines_acceso: [{ pin: '4839' }],
      telefonos_acceso: [{ id: 3, telefono: '3311112222' }],
    }),
  )
  await render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )
  expect(await screen.findByText('0012345')).toBeTruthy()
  expect(screen.queryByText('Controles')).toBeNull()
  expect(screen.queryByText('Teléfonos')).toBeNull()
  expect(screen.queryByText('33 1111 2222')).toBeNull()
  expect(screen.queryByTestId('pin-accesos')).toBeNull()
  expect(screen.queryByText('PIN de acceso')).toBeNull()
})

test('cuenta de servicio: muestra sus medios aunque no tenga tipo de cuota', async () => {
  rpc.mockResolvedValue({ data: ['tarjeta', 'telefono'], error: null })
  from.mockImplementation(
    tablas({
      tarjetas_acceso: [{ id: 1, numero: '0099887', descripcion: 'Camión' }],
      telefonos_acceso: [{ id: 3, telefono: '3311112222' }],
    }),
  )
  await render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )
  expect(await screen.findByText('0099887')).toBeTruthy()
  expect(screen.getByText('33 1111 2222')).toBeTruthy()
  expect(screen.queryByText('Tu domicilio no tiene medios de acceso configurados.')).toBeNull()
})

test('error al leer los medios muestra el error de carga', async () => {
  rpc.mockResolvedValue({ data: null, error: { message: 'x' } })
  from.mockImplementation(tablas({}))
  await render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )
  expect(await screen.findByText('Reintentar')).toBeTruthy()
})

test('sin tipo de cuota no muestra medios', async () => {
  from.mockImplementation(tablas({ tarjetas_acceso: [{ id: 1, numero: '0012345', descripcion: null }] }))
  await render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )
  expect(await screen.findByText('Tu domicilio no tiene medios de acceso configurados.')).toBeTruthy()
  expect(screen.queryByText('0012345')).toBeNull()
  expect(screen.queryByText('Tarjetas')).toBeNull()
  expect(screen.queryByText('PIN de acceso')).toBeNull()
})

test('sin registros muestra vacíos', async () => {
  rpc.mockResolvedValue({ data: ['tarjeta', 'control', 'pin', 'telefono'], error: null })
  from.mockImplementation(
    tablas({
    }),
  )
  await render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )
  expect(await screen.findByText('Sin tarjetas registradas.')).toBeTruthy()
  expect(screen.getByText('Sin PIN')).toBeTruthy()
  expect(screen.queryByText('Generar mi PIN')).toBeNull()
})

const yoApi = {
  telefono: '3300000001',
  domicilios: [{ id: 12, direccion: 'Calle Demo 1', fraccionamiento: 'Fracc Demo', es_principal: true, nombre: 'Ana' }],
}
const conPinEnMedios = () =>
  rpc.mockResolvedValue({ data: ['pin'], error: null })
  from.mockImplementation(
    tablas({
    }),
  )
const montar = () =>
  render(
    <SesionProvider>
      <Accesos />
    </SesionProvider>,
  )

test('principal sin PIN: Generar mi PIN lo muestra', async () => {
  conPinEnMedios()
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/api/app/yo')) return respuesta(200, yoApi)
    if (url.endsWith('/domicilios/12/estado')) return respuesta(200, { pin: null, puede_generar_pin: true, pin_disponible: true })
    if (url.endsWith('/domicilios/12/pin')) return respuesta(201, { pin: '7310' })
    return respuesta(404, { error: 'x' })
  })
  await montar()
  await fireEvent.press(await screen.findByText('Generar mi PIN'))
  expect((await screen.findByTestId('pin-accesos')).props.children).toBe('7310')
  expect(fetchMock.mock.calls.filter(([u]) => String(u).endsWith('/pin'))).toHaveLength(1)
})

test('sin PIN y sin sincronizar: aviso de no disponible', async () => {
  conPinEnMedios()
  fetchMock.mockImplementation(async (url: string) => {
    if (url.endsWith('/api/app/yo')) return respuesta(200, yoApi)
    if (url.endsWith('/estado')) return respuesta(200, { pin: null, puede_generar_pin: false, pin_disponible: false })
    return respuesta(404, { error: 'x' })
  })
  await montar()
  expect(await screen.findByText('Tu PIN aún no está disponible. Contacta a la administración.')).toBeTruthy()
  expect(screen.queryByText('Generar mi PIN')).toBeNull()
})
