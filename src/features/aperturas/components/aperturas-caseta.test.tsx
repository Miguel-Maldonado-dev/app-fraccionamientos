import { describe, expect, test, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MSG_SIN_SALIDAS } from '../motivos'
import { AperturasCaseta } from './aperturas-caseta'

const refresh = vi.fn()
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }))

const salidas = [
  { salidaId: 's1', nombre: 'Pluma visitas' },
  { salidaId: 's2', nombre: 'Peatonal' },
]
const domicilios = [{ id: 9, direccion: 'Lago 1', residente: 'Ana' }]

describe('AperturasCaseta', () => {
  test('muestra un botón por salida habilitada', () => {
    render(<AperturasCaseta salidas={salidas} domicilios={domicilios} abrir={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Pluma visitas' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Peatonal' })).toBeInTheDocument()
  })

  test('sin salidas: aviso para pedir la configuración', () => {
    render(<AperturasCaseta salidas={[]} domicilios={domicilios} abrir={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent(MSG_SIN_SALIDAS)
  })

  test('sin motivo no llama a la acción', async () => {
    const abrir = vi.fn()
    const user = userEvent.setup()
    render(<AperturasCaseta salidas={salidas} domicilios={domicilios} abrir={abrir} />)
    await user.click(screen.getByRole('button', { name: 'Pluma visitas' }))
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Elige un motivo')
    expect(abrir).not.toHaveBeenCalled()
  })

  test('visita exige domicilio; emergencia abre y muestra "Abierto"', async () => {
    const abrir = vi.fn().mockResolvedValue({ ok: true, data: { status: 'opened' } })
    const user = userEvent.setup()
    render(<AperturasCaseta salidas={salidas} domicilios={domicilios} abrir={abrir} />)
    await user.click(screen.getByRole('button', { name: 'Pluma visitas' }))
    await user.click(screen.getByRole('combobox', { name: /motivo/i }))
    await user.click(screen.getByRole('option', { name: 'Visita' }))
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Para una visita elige el domicilio')

    await user.click(screen.getByRole('combobox', { name: /motivo/i }))
    await user.click(screen.getByRole('option', { name: 'Emergencia' }))
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    expect(abrir).toHaveBeenCalledWith('s1', 'emergencia', null, null)
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Abierto'))
    expect(refresh).toHaveBeenCalled()
  })

  test('error de la acción se muestra en el botón', async () => {
    const abrir = vi.fn().mockResolvedValue({ ok: false, error: 'Demasiados intentos, espera un momento' })
    const user = userEvent.setup()
    render(<AperturasCaseta salidas={salidas} domicilios={domicilios} abrir={abrir} />)
    await user.click(screen.getByRole('button', { name: 'Pluma visitas' }))
    await user.click(screen.getByRole('combobox', { name: /motivo/i }))
    await user.click(screen.getByRole('option', { name: 'Paquetería' }))
    await user.click(screen.getByRole('button', { name: 'Abrir' }))
    await waitFor(() => expect(screen.getByText('Demasiados intentos, espera un momento')).toBeInTheDocument())
  })

  test('una cuenta de servicio aparece en el selector de domicilio con la etiqueta "Servicio"', async () => {
    const user = userEvent.setup()
    const conServicio = [...domicilios, { id: 10, direccion: 'Basura', residente: null, esServicio: true }]
    render(<AperturasCaseta salidas={salidas} domicilios={conServicio} abrir={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Pluma visitas' }))
    await user.click(screen.getByRole('combobox', { name: /domicilio/i }))
    expect(screen.getByRole('option', { name: /Basura/ })).toHaveTextContent('Servicio')
    expect(screen.getByRole('option', { name: /Lago 1/ })).not.toHaveTextContent('Servicio')
  })
})

