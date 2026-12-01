import { fireEvent, render, screen } from '@testing-library/react-native'
import { aLocal, deLocal, SelectorFecha } from './selector-fecha.web'

test('aLocal/deLocal: ida y vuelta en hora local', () => {
  const d = new Date(2026, 10, 30, 9, 5)
  expect(aLocal(d)).toBe('2026-11-30T09:05')
  expect(deLocal('2026-11-30T09:05')).toEqual(d)
  expect(deLocal('')).toBeNull()
})

test('input datetime-local con valor, mínimo y cambio', async () => {
  const onCambio = jest.fn()
  const minimo = new Date(2026, 10, 30, 8, 0)
  await render(<SelectorFecha etiqueta="Desde" valor={new Date(2026, 10, 30, 9, 0)} minimo={minimo} onCambio={onCambio} testID="desde" />)
  const input = screen.getByLabelText('Desde')
  expect(input.props.type).toBe('datetime-local')
  expect(input.props.value).toBe('2026-11-30T09:00')
  expect(input.props.min).toBe('2026-11-30T08:00')
  fireEvent(input, 'change', { currentTarget: { value: '2026-12-01T10:30' } })
  expect(onCambio).toHaveBeenLastCalledWith(new Date(2026, 11, 1, 10, 30))
  fireEvent(input, 'change', { currentTarget: { value: '2026-11-29T10:30' } })
  expect(onCambio).toHaveBeenLastCalledWith(minimo)
})
