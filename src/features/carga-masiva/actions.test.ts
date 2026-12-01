import { beforeEach, describe, expect, test, vi } from 'vitest'
import { getTenantContext, type TenantContext } from '@/lib/auth/tenant-context'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import { crearTarjetaEn } from '@/features/accesos/mutaciones'
import { crearControlEn } from '@/features/controles/mutaciones'
import { crearDomicilioEn } from '@/features/domicilios/mutaciones'
import { darAccesoAppEn } from '@/features/residentes/acceso-app'
import { crearResidenteConIdEn } from '@/features/residentes/mutaciones'
import { instalacionDe } from '@/features/sincronizacion/cola'
import { dispararSincronizacion } from '@/features/sincronizacion/disparar'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { datosExportacion, ejecutarBloque, previsualizarCarga } from './actions'
import { MSG_CUENTA_SIN_CREDENCIAL, MSG_NOTA_CUENTA_EXISTENTE } from './ejecucion'
import { construirSnapshot, telefonosConCuenta } from './snapshot'
import type { Snapshot } from './tipos'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/features/sincronizacion/cola', () => ({ encolar: vi.fn(), instalacionDe: vi.fn() }))
vi.mock('@/features/sincronizacion/disparar', () => ({ dispararSincronizacion: vi.fn() }))
vi.mock('@/features/domicilios/mutaciones', () => ({ crearDomicilioEn: vi.fn() }))
vi.mock('@/features/residentes/mutaciones', () => ({ crearResidenteConIdEn: vi.fn() }))
vi.mock('@/features/residentes/acceso-app', () => ({ darAccesoAppEn: vi.fn() }))
vi.mock('@/features/accesos/mutaciones', () => ({ crearTarjetaEn: vi.fn() }))
vi.mock('@/features/controles/mutaciones', () => ({ crearControlEn: vi.fn() }))
vi.mock('./password', () => ({ generarPassword: vi.fn(() => 'Temporal23') }))
vi.mock('./snapshot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./snapshot')>()),
  construirSnapshot: vi.fn(),
  telefonosConCuenta: vi.fn(),
}))
vi.mock('@/lib/auth/tenant-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/tenant-context')>()),
  getTenantContext: vi.fn(),
}))

const SUPER: TenantContext = {
  userId: 'u0',
  email: 'root@plataforma.mx',
  perfil: { nombre: 'Root', email: 'root@plataforma.mx', rol: 'super_admin', activo: true, fraccionamientoId: null },
  fraccionamiento: null,
}
const ADMIN: TenantContext = {
  ...SUPER,
  perfil: { ...SUPER.perfil!, rol: 'administrador', fraccionamientoId: 7 },
  fraccionamiento: { id: 7, nombre: 'Fracc Demo' },
}

function snap(parcial: Partial<Snapshot> = {}): Snapshot {
  return {
    direcciones: new Map(),
    tiposCuota: new Map([['mensual', 3]]),
    tarjetas: new Set(),
    controles: new Map(),
    telefonosConCuenta: new Set(),
    tarjetasPorDomicilio: new Map(),
    limites: { maxResidentes: 5, maxTarjetas: 5, maxControles: 2 },
    ...parcial,
  }
}

function filaDom(fila: number, direccion: string, telefono: string | null): Record<string, string> {
  return {
    __fila: String(fila),
    direccion,
    residente: telefono ? 'Ana Pérez' : '',
    telefono: telefono ?? '',
    tipo_cuota: 'Mensual',
    fecha_alta: '2026-11-20',
    observaciones: '',
  }
}

let cuentas = fakeQuery()

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getTenantContext).mockResolvedValue(SUPER)
  vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: fakeQuery({ data: { id: 7 } }) }) as never)
  cuentas = fakeQuery()
  vi.mocked(createAdminClient).mockReturnValue(fakeSupabase({ cuentas_residente: cuentas }) as never)
  vi.mocked(instalacionDe).mockResolvedValue({ fid: 7, instalacionId: 'inst' })
  vi.mocked(construirSnapshot).mockResolvedValue(snap())
  vi.mocked(telefonosConCuenta).mockResolvedValue(new Set())
  let id = 100
  vi.mocked(crearDomicilioEn).mockImplementation(async () => ({ ok: true, data: { id: ++id } }))
  vi.mocked(crearResidenteConIdEn).mockImplementation(async () => ({ ok: true, data: ++id }))
  vi.mocked(darAccesoAppEn).mockResolvedValue({ ok: true, data: { cuentaCreada: true } })
  vi.mocked(crearTarjetaEn).mockResolvedValue({ ok: true, data: undefined })
  vi.mocked(crearControlEn).mockResolvedValue({ ok: true, data: undefined })
})

describe('permisos', () => {
  test('quien no es super admin recibe error sin tocar la base', async () => {
    vi.mocked(getTenantContext).mockResolvedValue(ADMIN)
    const form = new FormData()
    form.set('archivo', new File(['direccion\nA 1\n'], 'd.csv'))
    const rs = await Promise.all([
      previsualizarCarga(7, 'domicilios', form),
      ejecutarBloque(7, 'domicilios', [filaDom(2, 'A 1', '6141234567')]),
      datosExportacion(7, 'domicilios'),
    ])
    for (const r of rs) expect(r).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
    expect(createAdminClient).not.toHaveBeenCalled()
    expect(crearDomicilioEn).not.toHaveBeenCalled()
  })
})

describe('previsualizarCarga', () => {
  test('devuelve los estados de validar y el resumen', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(snap({ direcciones: new Map([['LAGO 1', 1]]) }))
    const form = new FormData()
    const csv = 'direccion,residente,telefono\nlago 1,,\nlago 2,Ana,6141234567\nlago 3,,123\n'
    form.set('archivo', new File([csv], 'd.csv'))
    const r = await previsualizarCarga(7, 'domicilios', form)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.filas.map((f) => f.estado)).toEqual(['omitir', 'crear', 'error'])
    expect(r.data.resumen).toEqual({ crear: 1, omitir: 1, error: 1 })
    expect(construirSnapshot).toHaveBeenCalledWith(expect.anything(), 7, ['6141234567'])
  })

  test('fraccionamiento inexistente ⇒ error antes de leer el archivo', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: fakeQuery({ data: null }) }) as never)
    const form = new FormData()
    form.set('archivo', new File(['nombre\nx\n'], 'd.csv'))
    const r = await previsualizarCarga(7, 'domicilios', form)
    expect(r).toEqual({ ok: false, error: 'Fraccionamiento no encontrado.' })
  })

  test('error de archivo sin filas', async () => {
    const form = new FormData()
    form.set('archivo', new File(['nombre\nx\n'], 'd.csv'))
    const r = await previsualizarCarga(7, 'domicilios', form)
    expect(r.ok).toBe(false)
  })
})

describe('ejecutarBloque domicilios', () => {
  test('cuenta nueva: credencial con contraseña y marca debe_cambiar_password', async () => {
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, 'LAGO 2', '6141234567')])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0]).toMatchObject({
      estado: 'creado',
      credencial: { direccion: 'LAGO 2', residente: 'Ana Pérez', usuario: '6141234567', password: 'Temporal23' },
    })
    // La carga dispara una vez por bloque: ni el residente ni su acceso disparan por fila.
    expect(darAccesoAppEn).toHaveBeenCalledWith(expect.any(Number), { telefono: '6141234567', password: 'Temporal23' }, { disparar: false })
    expect(vi.mocked(crearResidenteConIdEn).mock.calls[0][3]).toEqual({ disparar: false })
    expect(callsOf(cuentas, 'update')[0].args).toEqual([{ debe_cambiar_password: true }])
    expect(callsOf(cuentas, 'eq')[0].args).toEqual(['telefono', '6141234567'])
    expect(crearDomicilioEn).toHaveBeenCalledWith(7, 'u0', expect.objectContaining({ conceptoId: 3 }), {
      disparar: false,
    })
  })

  test('teléfono de acceso omitido por el tope: advertencia en la fila', async () => {
    vi.mocked(darAccesoAppEn).mockResolvedValue({ ok: true, data: { cuentaCreada: true, telefonoOmitido: 3 } })
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, 'LAGO 2', '6141234567')])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0].estado).toBe('creado')
    expect(r.data.resultados[0].advertencias).toContain(
      'Residente guardado; no se registró su teléfono de acceso porque el domicilio llegó al máximo (3).',
    )
  })

  test('cuenta existente: password null, nota y sin marca', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(snap({ telefonosConCuenta: new Set(['6141234567']) }))
    vi.mocked(darAccesoAppEn).mockResolvedValue({ ok: true, data: { cuentaCreada: false } })
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, 'LAGO 2', '6141234567')])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0].credencial).toMatchObject({ password: null, nota: MSG_NOTA_CUENTA_EXISTENTE })
    expect(darAccesoAppEn).toHaveBeenCalledWith(expect.any(Number), { telefono: '6141234567', password: undefined }, { disparar: false })
    expect(callsOf(cuentas, 'update')).toHaveLength(0)
  })

  test('mismo teléfono en el bloque: la segunda fila dice "Misma cuenta que"', async () => {
    vi.mocked(darAccesoAppEn)
      .mockResolvedValueOnce({ ok: true, data: { cuentaCreada: true } })
      .mockResolvedValueOnce({ ok: true, data: { cuentaCreada: false } })
    const filas = [filaDom(2, 'LAGO 2', '6141234567'), filaDom(3, 'LAGO 3', '6141234567')]
    const r = await ejecutarBloque(7, 'domicilios', filas)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[1].credencial).toMatchObject({ password: null, nota: 'Misma cuenta que LAGO 2' })
  })

  test('falla después de crear la cuenta: "Cuenta creada sin credencial"', async () => {
    vi.mocked(darAccesoAppEn).mockResolvedValue({ ok: false, error: 'El teléfono ya está en el domicilio' })
    vi.mocked(telefonosConCuenta).mockResolvedValue(new Set(['6141234567']))
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, 'LAGO 2', '6141234567')])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0]).toMatchObject({ estado: 'error', motivo: MSG_CUENTA_SIN_CREDENCIAL })
    expect(r.data.resultados[0].credencial?.password).toBeNull()
    expect(r.data.resultados[0].credencial?.nota).toBeUndefined()
    expect(callsOf(cuentas, 'update')[0].args).toEqual([{ debe_cambiar_password: true }])
    expect(callsOf(cuentas, 'eq')[0].args).toEqual(['telefono', '6141234567'])
  })

  test('falla al marcar la cuenta: "Cuenta creada sin credencial"', async () => {
    cuentas = fakeQuery({ error: { message: 'boom' } })
    vi.mocked(createAdminClient).mockReturnValue(fakeSupabase({ cuentas_residente: cuentas }) as never)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, 'LAGO 2', '6141234567')])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0]).toMatchObject({ estado: 'error', motivo: MSG_CUENTA_SIN_CREDENCIAL })
  })

  test('domicilio que ya existe en el snapshot nuevo ⇒ omitido sin escribir', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(snap({ direcciones: new Map([['LAGO 2', 1]]) }))
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, 'LAGO 2', null)])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0]).toMatchObject({
      estado: 'omitido',
      advertencias: ['Domicilio existente: revisar manualmente'],
    })
    expect(crearDomicilioEn).not.toHaveBeenCalled()
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('filas omitir/error del servidor pasan sin escribir', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(snap({ direcciones: new Map([['Y', 1]]) }))
    const r = await ejecutarBloque(7, 'domicilios', [filaDom(2, '', null), filaDom(3, 'Y', null)])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados.map((x) => x.estado)).toEqual(['error', 'omitido'])
    expect(r.data.resultados[0].motivo).toBe('La dirección es obligatoria')
    expect(crearDomicilioEn).not.toHaveBeenCalled()
  })

  test('no confía en el cliente: revalida filas crudas y rechaza las inválidas', async () => {
    const r = await ejecutarBloque(7, 'domicilios', [
      { ...filaDom(2, 'LAGO 2', '123'), estado: 'crear' },
      filaDom(3, 'LAGO 3', null),
      filaDom(4, 'LAGO 3', null),
    ])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados.map((x) => [x.fila, x.estado])).toEqual([
      [2, 'error'],
      [3, 'creado'],
      [4, 'error'],
    ])
    expect(r.data.resultados[0].motivo).toBe('El teléfono debe tener 10 dígitos')
    expect(crearDomicilioEn).toHaveBeenCalledTimes(1)
  })

  test('filas con forma inválida ⇒ error de bloque', async () => {
    const r = await ejecutarBloque(7, 'domicilios', [{ direccion: 5 } as never])
    expect(r.ok).toBe(false)
    expect(crearDomicilioEn).not.toHaveBeenCalled()
  })

  test('sincronización disparada una sola vez por bloque', async () => {
    const filas = [filaDom(2, 'A', null), filaDom(3, 'B', null), filaDom(4, 'C', null)]
    const r = await ejecutarBloque(7, 'domicilios', filas)
    expect(r.ok).toBe(true)
    expect(crearDomicilioEn).toHaveBeenCalledTimes(3)
    expect(dispararSincronizacion).toHaveBeenCalledTimes(1)
    expect(dispararSincronizacion).toHaveBeenCalledWith(7)
  })

  test('sin instalación no dispara', async () => {
    vi.mocked(instalacionDe).mockResolvedValue(null)
    await ejecutarBloque(7, 'domicilios', [filaDom(2, 'A', null)])
    expect(dispararSincronizacion).not.toHaveBeenCalled()
  })

  test('más de 50 filas ⇒ error', async () => {
    const filas = Array.from({ length: 51 }, (_, i) => filaDom(i + 2, `D${i}`, null))
    const r = await ejecutarBloque(7, 'domicilios', filas)
    expect(r.ok).toBe(false)
  })
})

describe('ejecutarBloque tarjetas y controles', () => {
  test('tarjeta existente omitida; nueva creada sin disparar por fila', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(snap({ direcciones: new Map([['A', 1]]), tarjetas: new Set(['5']) }))
    const filas = [
      { __fila: '2', direccion: 'A', tarjeta: '5', descripcion: '' },
      { __fila: '3', direccion: 'A', tarjeta: '6', descripcion: '' },
    ]
    const r = await ejecutarBloque(7, 'tarjetas', filas)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados.map((x) => x.estado)).toEqual(['omitido', 'creado'])
    expect(crearTarjetaEn).toHaveBeenCalledWith(7, 1, { numero: '6', descripcion: '' }, { disparar: false })
    expect(dispararSincronizacion).toHaveBeenCalledTimes(1)
  })

  test('control con mismos códigos omitido', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(
      snap({ direcciones: new Map([['A', 1]]), controles: new Map([[1, ['10,20']]]) }),
    )
    const fila = { __fila: '2', direccion: 'A', boton1: '10', boton2: '20', boton3: '', boton4: '', descripcion: '' }
    const r = await ejecutarBloque(7, 'controles', [fila])
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados[0].estado).toBe('omitido')
    expect(crearControlEn).not.toHaveBeenCalled()
  })

  test('el servidor revalida el tope de tarjetas del domicilio con el snapshot nuevo', async () => {
    vi.mocked(construirSnapshot).mockResolvedValue(
      snap({
        direcciones: new Map([['A', 1]]),
        tarjetasPorDomicilio: new Map([[1, 4]]),
        limites: { maxResidentes: 5, maxTarjetas: 5, maxControles: 2 },
      }),
    )
    const filas = [
      { __fila: '2', direccion: 'A', tarjeta: '6', descripcion: '' },
      { __fila: '3', direccion: 'A', tarjeta: '7', descripcion: '' },
    ]
    const r = await ejecutarBloque(7, 'tarjetas', filas)
    if (!r.ok) throw new Error(r.error)
    expect(r.data.resultados.map((x) => [x.estado, x.motivo])).toEqual([
      ['creado', undefined],
      ['error', 'El domicilio ya tiene el máximo de tarjetas (5)'],
    ])
    expect(crearTarjetaEn).toHaveBeenCalledTimes(1)
  })
})

describe('datosExportacion', () => {
  test('domicilios con residente principal, teléfono y tipo de cuota', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({
        fraccionamientos: fakeQuery({ data: { id: 7 } }),
        domicilios: fakeQuery({ data: [{ id: 1, direccion: 'A', fecha_alta: '2026-01-01', observaciones: null }] }),
        residentes: fakeQuery({ data: [{ domicilio_id: 1, nombre: 'Ana', telefono: '6141234567' }] }),
        domicilio_concepto: fakeQuery({ data: [{ domicilio_id: 1, concepto_id: 3 }] }),
        conceptos_pago: fakeQuery({ data: [{ id: 3, nombre: 'Mensual' }] }),
      }) as never,
    )
    const r = await datosExportacion(7, 'domicilios')
    if (!r.ok) throw new Error(r.error)
    expect(r.data.filas).toEqual([
      {
        direccion: 'A',
        residente: 'Ana',
        telefono: '6141234567',
        tipo_cuota: 'Mensual',
        fecha_alta: '2026-01-01',
        observaciones: '',
      },
    ])
  })
})
