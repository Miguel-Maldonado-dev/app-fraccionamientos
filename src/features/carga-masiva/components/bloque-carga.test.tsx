import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import type { FilaPrevia } from '../tipos'
import { BloqueCarga, type AccionesCarga } from './bloque-carga'
import { AVISO_DESCARGA } from './credenciales'
import { CargaMasivaTab, MSG_ORDEN_CARGA } from './carga-masiva-tab'

const { descargar, credencialesExcel, credencialesPdf, libroExcel, cargarLogo } = vi.hoisted(() => ({
  descargar: vi.fn(),
  credencialesExcel: vi.fn(),
  credencialesPdf: vi.fn(),
  libroExcel: vi.fn(),
  cargarLogo: vi.fn().mockResolvedValue(null),
}))
vi.mock('@/lib/download', () => ({ descargar }))
vi.mock('@/lib/logo-pdf', () => ({ cargarLogo }))
vi.mock('../export/credenciales', () => ({ credencialesExcel, credencialesPdf, libroExcel }))

const fila = (n: number, estado: FilaPrevia['estado'] = 'crear', motivo?: string): FilaPrevia => ({
  fila: n,
  estado,
  motivo,
  advertencias: [],
  datos: { direccion: `CALLE ${n}`, residente: 'Ana', telefono: '6141234567', tipoCuotaId: null, fechaAlta: '2026-01-01', observaciones: null },
})

type Mocks = { previsualizar: Mock; ejecutar: Mock; exportar: Mock }

function acciones(filas: FilaPrevia[]): Mocks {
  const resumen = {
    crear: filas.filter((f) => f.estado === 'crear').length,
    omitir: filas.filter((f) => f.estado === 'omitir').length,
    error: filas.filter((f) => f.estado === 'error').length,
  }
  return {
    previsualizar: vi.fn().mockResolvedValue({
      ok: true,
      data: { filas, resumen, crudas: filas.map((f) => ({ __fila: String(f.fila), direccion: `CALLE ${f.fila}` })) },
    }),
    ejecutar: vi.fn(async (_t: unknown, bloque: Record<string, string>[]) => ({
      ok: true,
      data: {
        resultados: bloque.map((f) => ({
          fila: Number(f.__fila),
          estado: 'creado',
          advertencias: [],
          credencial: { direccion: `CALLE ${f.__fila}`, residente: 'Ana', usuario: '6141234567', password: `pw${f.__fila}` },
        })),
      },
    })),
    exportar: vi.fn().mockResolvedValue({ ok: true, data: { filas: [{ direccion: 'A', residente: 'Ana' }] } }),
  }
}

async function cargar(a: Mocks) {
  render(<BloqueCarga tipo="domicilios" titulo="Domicilios" descripcion="d" fraccionamiento="Lago Amadeo" acciones={a as unknown as AccionesCarga} />)
  const input = document.querySelector('input[type=file]') as HTMLInputElement
  await userEvent.upload(input, new File(['x'], 'domicilios.csv', { type: 'text/csv' }))
}

beforeEach(() => {
  vi.clearAllMocks()
  credencialesExcel.mockResolvedValue(new Blob(['x']))
  credencialesPdf.mockReturnValue(new Blob(['x']))
  libroExcel.mockResolvedValue(new Blob(['x']))
})

describe('BloqueCarga', () => {
  it('muestra la vista previa con resumen y estados', async () => {
    const a = acciones([fila(2), fila(3, 'omitir', 'Ya existe'), fila(4, 'error', 'Dirección duplicada en el archivo')])
    await cargar(a)
    expect(await screen.findByText('1 a crear · 1 omitidas · 1 con error')).toBeInTheDocument()
    expect(a.previsualizar.mock.calls[0][0]).toBe('domicilios')
    expect((a.previsualizar.mock.calls[0][1] as FormData).get('archivo')).toBeInstanceOf(File)
    expect(screen.getByText('Dirección duplicada en el archivo')).toBeInTheDocument()
    expect(screen.getByText('CALLE 2 · Ana · 6141234567')).toBeInTheDocument()
  })

  it('error del archivo ⇒ alerta sin tabla', async () => {
    const a = acciones([])
    a.previsualizar.mockResolvedValue({ ok: false, error: 'Falta la columna direccion' })
    await cargar(a)
    expect(await screen.findByRole('alert')).toHaveTextContent('Falta la columna direccion')
    expect(screen.queryByTestId('resumen')).toBeNull()
  })

  it('confirma en bloques de 50, en orden, solo filas a crear, y ofrece credenciales', async () => {
    const filas = [...Array.from({ length: 120 }, (_, i) => fila(i + 2)), fila(500, 'omitir'), fila(501, 'error', 'x')]
    const a = acciones(filas)
    await cargar(a)
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar importación' }))
    expect(await screen.findByText('120 creadas · 1 omitidas · 1 con error')).toBeInTheDocument()
    const bloques = a.ejecutar.mock.calls.map((c) => (c[1] as Record<string, string>[]).map((f) => Number(f.__fila)))
    expect(bloques.map((b) => b.length)).toEqual([50, 50, 20])
    expect(bloques.flat()).toEqual(filas.slice(0, 120).map((f) => f.fila))
    expect(screen.getByText(AVISO_DESCARGA)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Credenciales en Excel' }))
    await waitFor(() => expect(descargar).toHaveBeenCalled())
    const creds = credencialesExcel.mock.lastCall![0]
    expect(creds).toHaveLength(120)
    expect(creds[0].password).toBe('pw2')
    expect(descargar.mock.lastCall![1]).toMatch(/^credenciales-lago-amadeo-\d{4}-\d{2}-\d{2}\.xlsx$/)

    await userEvent.click(screen.getByRole('button', { name: 'Credenciales en PDF' }))
    await waitFor(() => expect(credencialesPdf).toHaveBeenCalled())
    expect(credencialesPdf.mock.lastCall![1]).toMatchObject({ fraccionamiento: 'Lago Amadeo' })
    expect(cargarLogo).toHaveBeenCalled()
  })

  it('muestra el progreso mientras importa', async () => {
    const a = acciones(Array.from({ length: 60 }, (_, i) => fila(i + 2)))
    let soltar!: () => void
    const original = a.ejecutar.getMockImplementation()!
    a.ejecutar.mockImplementationOnce(async (t: unknown, b: Record<string, string>[]) => {
      const r = await original(t, b)
      await new Promise<void>((ok) => (soltar = ok))
      return r
    })
    await cargar(a)
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar importación' }))
    expect(await screen.findByText('Importando… 0 de 60')).toBeInTheDocument()
    soltar()
    expect(await screen.findByText('60 creadas · 0 omitidas · 0 con error')).toBeInTheDocument()
  })

  it('bloque fallido ⇒ detiene y marca filas sin importar', async () => {
    const a = acciones(Array.from({ length: 60 }, (_, i) => fila(i + 2)))
    a.ejecutar.mockImplementationOnce(async () => ({ ok: false, error: 'Sin permiso.' }))
    await cargar(a)
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar importación' }))
    expect(await screen.findByText('0 creadas · 0 omitidas · 60 con error')).toBeInTheDocument()
    expect(a.ejecutar).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alert')).toHaveTextContent('Sin permiso.')
    expect(screen.getAllByText('Sin importar')).toHaveLength(60)
    expect(screen.getByRole('alert')).toHaveTextContent('restablécelas desde el detalle del domicilio')
  })

  it('excepción de red ⇒ mensaje de detención con aviso de contraseñas', async () => {
    const a = acciones([fila(2)])
    a.ejecutar.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await cargar(a)
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar importación' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'La importación se detuvo. Si ya se crearon cuentas en ese bloque, sus contraseñas no se pudieron recuperar: restablécelas desde el detalle del domicilio. Vuelve a cargar el archivo para continuar; lo ya creado se omitirá.',
    )
  })

  it('el CSV de errores incluye las filas sin importar', async () => {
    const a = acciones([...Array.from({ length: 60 }, (_, i) => fila(i + 2)), fila(70, 'error', 'Mala')])
    a.ejecutar.mockImplementationOnce(async () => ({ ok: false, error: 'Sin permiso.' }))
    await cargar(a)
    await userEvent.click(await screen.findByRole('button', { name: 'Confirmar importación' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar errores' }))
    const texto = await (descargar.mock.lastCall![0] as Blob).text()
    expect(texto).toContain('2,Sin importar')
    expect(texto).toContain('61,Sin importar')
    expect(texto).toContain('70,Mala')
  })

  it('descarga el CSV de errores', async () => {
    await cargar(acciones([fila(2), fila(3, 'error', 'Dirección duplicada en el archivo')]))
    await userEvent.click(await screen.findByRole('button', { name: 'Descargar errores' }))
    const [blob, nombre] = descargar.mock.lastCall!
    expect(nombre).toMatch(/^errores-domicilios-lago-amadeo-.*\.csv$/)
    expect(await (blob as Blob).text()).toContain('3,Dirección duplicada en el archivo')
  })

  it('exporta en CSV y Excel con datosExportacion', async () => {
    const a = acciones([])
    render(<BloqueCarga tipo="domicilios" titulo="Domicilios" descripcion="d" fraccionamiento="Lago Amadeo" acciones={a as unknown as AccionesCarga} />)
    await userEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'CSV' }))
    await waitFor(() => expect(descargar).toHaveBeenCalled())
    expect(a.exportar).toHaveBeenCalledWith('domicilios')
    const [blob, nombre] = descargar.mock.lastCall!
    expect(nombre).toMatch(/^carga-domicilios-lago-amadeo-\d{4}-\d{2}-\d{2}\.csv$/)
    expect(await (blob as Blob).text()).toContain('direccion,residente,telefono,tipo_cuota,fecha_alta,observaciones\r\nA,Ana,,,,')

    await userEvent.click(screen.getByRole('button', { name: 'Exportar' }))
    await userEvent.click(screen.getByRole('menuitem', { name: /Excel/ }))
    await waitFor(() => expect(libroExcel).toHaveBeenCalled())
    expect(libroExcel.mock.lastCall![2]).toEqual([['A', 'Ana', '', '', '', '']])
    expect(descargar.mock.lastCall![1]).toMatch(/\.xlsx$/)
  })
})

describe('CargaMasivaTab', () => {
  it('muestra el aviso de orden y los tres bloques', () => {
    render(<CargaMasivaTab fraccionamiento="Lago Amadeo" acciones={acciones([]) as unknown as AccionesCarga} />)
    expect(screen.getByText(MSG_ORDEN_CARGA)).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Descargar plantilla' })).toHaveLength(3)
  })
})
