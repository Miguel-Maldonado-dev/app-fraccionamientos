import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { DomicilioInfo } from '../queries'
import { DomiciliosTable } from './domicilios-table'

const { push } = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn() }) }))

const row = (id: number, direccion: string, estatus: string): DomicilioInfo => ({
  id,
  direccion,
  fecha_alta: '2026-01-05',
  observaciones: null,
  residente_principal: 'Ana',
  id_concepto: null,
  tipo_cuota: null,
  medios: null,
  estatus,
  acceso: null,
  acceso_manual: false,
  es_servicio: false,
  perfil_servicio_nombre: null,
})
const rows = [row(1, 'LAGO UNO', 'Al corriente'), row(2, 'LAGO DOS', 'Moroso'), row(3, 'BOSQUE 3', 'Al corriente')]

describe('DomiciliosTable', () => {
  afterEach(() => push.mockClear())

  test('muestra las columnas', () => {
    render(<DomiciliosTable rows={rows} />)
    for (const name of ['Dirección', 'Fecha de Registro', 'Residente Principal', 'Estatus', 'Acciones']) {
      expect(screen.getByRole('columnheader', { name })).toBeInTheDocument()
    }
  })

  test('badge rojo para Moroso', () => {
    render(<DomiciliosTable rows={rows} />)
    expect(screen.getByText('Moroso').className).toContain('bg-danger-light')
  })

  test('ordenar por Dirección invierte el orden', async () => {
    render(<DomiciliosTable rows={rows} />)
    const first = () => within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0].textContent
    const btn = within(screen.getByRole('columnheader', { name: 'Dirección' })).getByRole('button')
    await userEvent.click(btn)
    expect(first()).toBe('BOSQUE 3')
    await userEvent.click(btn)
    expect(first()).toBe('LAGO UNO')
  })

  test('la fila muestra un menú de acciones con Ver detalle', async () => {
    render(<DomiciliosTable rows={rows} />)
    await userEvent.click(screen.getAllByRole('button', { name: /Acciones de/ })[0])
    expect(screen.getByRole('menuitem', { name: 'Ver detalle' })).toHaveAttribute('href', '/domicilios/1')
  })

  test('al hacer clic en una fila abre el detalle del domicilio', async () => {
    render(<DomiciliosTable rows={rows} />)
    await userEvent.click(screen.getByText('Moroso'))
    expect(push).toHaveBeenCalledWith('/domicilios/2')
  })

  test('la dirección es un enlace al detalle para teclado y lector de pantalla', () => {
    render(<DomiciliosTable rows={rows} />)
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toHaveAttribute('href', '/domicilios/1')
  })

  test('abrir el menú de acciones no navega', async () => {
    render(<DomiciliosTable rows={rows} />)
    await userEvent.click(screen.getAllByRole('button', { name: /Acciones de/ })[0])
    expect(push).not.toHaveBeenCalled()
  })

  test('sin props muestra el estatus y enlaza a /domicilios/<id>', () => {
    render(<DomiciliosTable rows={rows} />)
    expect(screen.getByRole('columnheader', { name: 'Estatus' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toHaveAttribute('href', '/domicilios/1')
  })

  test('mostrarEstatus=false oculta la columna y hrefBase cambia los enlaces', () => {
    render(
      <DomiciliosTable rows={rows} mostrarEstatus={false} hrefBase="/admin/fraccionamientos/5/domicilios" />,
    )
    expect(screen.queryByRole('columnheader', { name: 'Estatus' })).not.toBeInTheDocument()
    expect(screen.queryByText('Moroso')).not.toBeInTheDocument()
    expect(screen.queryByText('Al corriente')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'LAGO UNO' })).toHaveAttribute(
      'href',
      '/admin/fraccionamientos/5/domicilios/1',
    )
  })

  test('mostrarTipoCuota agrega la columna Tipo de cuota con el nombre', () => {
    render(<DomiciliosTable rows={[{ ...rows[0], tipo_cuota: 'Completa' }]} mostrarEstatus={false} mostrarTipoCuota />)
    expect(screen.getByRole('columnheader', { name: 'Tipo de cuota' })).toBeInTheDocument()
    expect(screen.getByText('Completa')).toBeInTheDocument()
  })

  test('una cuenta de servicio muestra la etiqueta "Servicio" y no su estatus ni "Sin asignar"', () => {
    const servicio = { ...rows[0], id: 9, direccion: 'BASURA', es_servicio: true, perfil_servicio_nombre: 'Servicios' }
    render(<DomiciliosTable rows={[servicio, rows[1]]} mostrarTipoCuota />)
    const fila = screen.getByRole('row', { name: /BASURA/ })
    expect(within(fila).getByText('Servicio')).toBeInTheDocument()
    expect(within(fila).queryByText('Al corriente')).not.toBeInTheDocument()
    expect(within(fila).queryByText('Sin asignar')).not.toBeInTheDocument()
    expect(within(fila).getByRole('link', { name: 'BASURA' })).toHaveAttribute('href', '/domicilios/9')
    // Un domicilio normal no lleva la etiqueta.
    expect(within(screen.getByRole('row', { name: /LAGO DOS/ })).queryByText('Servicio')).not.toBeInTheDocument()
  })

  test('en modo servicio: encabezados "Nombre" y "Perfil de acceso", sin etiqueta y vacío propio', () => {
    const servicio = { ...rows[0], id: 9, direccion: 'BASURA', es_servicio: true, perfil_servicio_nombre: 'Servicios' }
    const { unmount } = render(<DomiciliosTable rows={[servicio]} mostrarTipoCuota mostrarEstatus={false} modoServicio />)
    expect(screen.getByRole('columnheader', { name: /Nombre/ })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: /Perfil de acceso/ })).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: /Tipo de cuota/ })).not.toBeInTheDocument()
    const fila = screen.getByRole('row', { name: /BASURA/ })
    expect(within(fila).getByText('Servicios')).toBeInTheDocument()
    expect(within(fila).queryByText('Servicio')).not.toBeInTheDocument()
    unmount()
    render(<DomiciliosTable rows={[]} modoServicio emptyDescription="Crea una." />)
    expect(screen.getByText('Sin cuentas de servicio')).toBeInTheDocument()
  })

  test('el menú de acciones no tiene "Eliminar" sin acciones', async () => {
    const user = userEvent.setup()
    render(<DomiciliosTable rows={rows} />)
    await user.click(screen.getByRole('button', { name: 'Acciones de LAGO UNO' }))
    expect(screen.getByRole('menuitem', { name: 'Ver detalle' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Eliminar' })).not.toBeInTheDocument()
  })

  test('con acciones muestra "Eliminar" debajo de "Ver detalle" y abre el diálogo de la fila', async () => {
    const user = userEvent.setup()
    const cargarResumen = vi.fn().mockResolvedValue({
      ok: true,
      data: { residentes: 1, cuotas: 0, tarjetas: 0, controles: 0, pin: false, pagos: false },
    })
    render(<DomiciliosTable rows={rows} acciones={{ cargarResumen, eliminar: vi.fn() }} />)
    await user.click(screen.getByRole('button', { name: 'Acciones de LAGO DOS' }))
    const items = screen.getAllByRole('menuitem').map((i) => i.textContent)
    expect(items).toEqual(['Ver detalle', 'Eliminar'])
    await user.click(screen.getByRole('menuitem', { name: 'Eliminar' }))
    expect(await screen.findByLabelText(/para confirmar/)).toBeInTheDocument()
    expect(cargarResumen).toHaveBeenCalledWith(2)
  })
})
