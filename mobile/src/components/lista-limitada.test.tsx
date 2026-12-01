import { fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'
import { ListaLimitada } from './lista-limitada'

const items = ['a', 'b', 'c', 'd', 'e', 'f']
const pintar = (x: string) => <Text key={x}>{`item ${x}`}</Text>

test('muestra 4 y "Ver más" despliega el resto; "Ver menos" la recorta', async () => {
  await render(<ListaLimitada items={items} render={pintar} />)
  expect(screen.getAllByText(/^item /)).toHaveLength(4)
  await fireEvent.press(screen.getByText('Ver más (2)'))
  expect(screen.getAllByText(/^item /)).toHaveLength(6)
  await fireEvent.press(screen.getByText('Ver menos'))
  expect(screen.getAllByText(/^item /)).toHaveLength(4)
})

test('con 4 o menos no hay botón', async () => {
  await render(<ListaLimitada items={items.slice(0, 4)} render={pintar} />)
  expect(screen.getAllByText(/^item /)).toHaveLength(4)
  expect(screen.queryByText(/Ver más/)).toBeNull()
})
