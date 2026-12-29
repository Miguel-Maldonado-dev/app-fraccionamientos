import { describe, expect, test } from 'vitest'
import type { Snapshot } from './tipos'
import { parsearFecha, validar } from './validar'

const HOY = '2026-11-20'

const snap = (s: Partial<Snapshot> = {}): Snapshot => ({
  direcciones: new Map([['ROBLE 1', 10]]),
  tiposCuota: new Map([['ordinaria', 3]]),
  tarjetas: new Set(['555']),
  controles: new Map([[10, ['100,200']]]),
  telefonosConCuenta: new Set(['6140000000']),
  tarjetasPorDomicilio: new Map([[10, 1]]),
  limites: { maxResidentes: 5, maxTarjetas: 5, maxControles: 2 },
  ...s,
})

const dom = (f: Partial<Record<string, string>>) => ({
  direccion: '',
  residente: '',
  telefono: '',
  tipo_cuota: '',
  fecha_alta: '',
  observaciones: '',
  ...f,
})

describe('validar domicilios', () => {
  test('fila válida normalizada', () => {
    const [r] = validar(
      'domicilios',
      [
        dom({
          __fila: '2',
          direccion: ' pino 2 ',
          residente: 'juan PÉREZ',
          telefono: '+52 614-123-4567',
          tipo_cuota: 'ORDINARIA',
        }),
      ],
      snap(),
      HOY,
    )
    expect(r).toEqual({
      fila: 2,
      estado: 'crear',
      advertencias: [],
      datos: {
        direccion: 'PINO 2',
        residente: 'Juan Pérez',
        telefono: '6141234567',
        tipoCuotaId: 3,
        fechaAlta: HOY,
        observaciones: null,
      },
    })
  })

  test.each([
    [dom({ direccion: '' }), 'La dirección es obligatoria'],
    [dom({ direccion: 'A', residente: 'X', telefono: '12345' }), 'El teléfono debe tener 10 dígitos'],
    [dom({ direccion: 'A', telefono: '6141234567' }), 'El teléfono requiere el nombre del residente'],
    [dom({ direccion: 'A', tipo_cuota: 'Premium' }), 'Tipo de cuota inexistente: Premium'],
    [dom({ direccion: 'A', fecha_alta: '31/02/2026' }), 'Fecha de alta inválida (usa AAAA-MM-DD o DD/MM/AAAA)'],
  ])('error %#', (fila, motivo) => {
    const [r] = validar('domicilios', [fila], snap(), HOY)
    expect(r.estado).toBe('error')
    expect(r.motivo).toBe(motivo)
  })

  test('residente sin teléfono es válido', () => {
    const [r] = validar('domicilios', [dom({ direccion: 'A', residente: 'Ana' })], snap(), HOY)
    expect(r.estado).toBe('crear')
  })

  test('excede el tope de domicilios del fraccionamiento ⇒ error en las filas sobrantes', () => {
    // Ya hay 1 (ROBLE 1) y el tope es 3: caben 2 nuevos.
    const r = validar(
      'domicilios',
      [dom({ direccion: 'A 1' }), dom({ direccion: 'ROBLE 1' }), dom({ direccion: 'A 2' }), dom({ direccion: 'A 3' })],
      snap({ maxDomicilios: 3 }),
      HOY,
    )
    expect(r.map((x) => x.estado)).toEqual(['crear', 'omitir', 'crear', 'error'])
    expect(r[3].motivo).toBe('Excede el máximo de domicilios del fraccionamiento (3)')
  })

  test('las cuentas de servicio no ocupan lugar del tope (98 domicilios + 2 servicio, tope 100)', () => {
    const direcciones = new Map<string, number>()
    for (let i = 1; i <= 98; i++) direcciones.set(`CASA ${i}`, i)
    direcciones.set('BASURA', 99)
    direcciones.set('GAS', 100)
    const r = validar(
      'domicilios',
      [dom({ direccion: 'NUEVA 1' }), dom({ direccion: 'NUEVA 2' }), dom({ direccion: 'NUEVA 3' })],
      snap({ direcciones, domiciliosOcupados: 98, maxDomicilios: 100 }),
      HOY,
    )
    expect(r.map((x) => x.estado)).toEqual(['crear', 'crear', 'error'])
    expect(r[2].motivo).toBe('Excede el máximo de domicilios del fraccionamiento (100)')
  })

  test('el nombre de una cuenta de servicio existente sigue contando como dirección ya registrada', () => {
    const r = validar(
      'domicilios',
      [dom({ direccion: 'basura' })],
      snap({ direcciones: new Map([['BASURA', 99]]), domiciliosOcupados: 0, maxDomicilios: 1 }),
      HOY,
    )
    expect(r[0].estado).toBe('omitir')
  })

  test('duplicado en el archivo ⇒ error en la segunda', () => {
    const r = validar('domicilios', [dom({ direccion: 'pino 2' }), dom({ direccion: 'PINO 2 ' })], snap(), HOY)
    expect(r.map((x) => x.estado)).toEqual(['crear', 'error'])
    expect(r[1].motivo).toBe('Dirección duplicada en el archivo')
  })

  test('una fila con error no reserva la dirección', () => {
    const r = validar('domicilios', [dom({ direccion: 'A', tipo_cuota: 'X' }), dom({ direccion: 'a' })], snap(), HOY)
    expect(r.map((x) => x.estado)).toEqual(['error', 'crear'])
  })

  test('existente ⇒ omitir con advertencia', () => {
    const [r] = validar('domicilios', [dom({ direccion: 'roble 1' })], snap(), HOY)
    expect(r.estado).toBe('omitir')
    expect(r.advertencias).toEqual(['Domicilio existente: revisar manualmente'])
  })

  test('cuenta existente y teléfono repetido', () => {
    const r = validar(
      'domicilios',
      [
        dom({ direccion: 'A', residente: 'X', telefono: '6140000000' }),
        dom({ direccion: 'B', residente: 'Y', telefono: '6141111111' }),
        dom({ direccion: 'C', residente: 'Z', telefono: '614 111 1111' }),
      ],
      snap(),
      HOY,
    )
    expect(r.map((x) => [x.estado, x.advertencias])).toEqual([
      ['crear', ['Cuenta existente: se vinculará']],
      ['crear', []],
      ['crear', ['Misma cuenta que B']],
    ])
  })
})

describe('parsearFecha', () => {
  test.each([
    ['', HOY],
    ['2026-1-5', '2026-01-05'],
    ['05/01/2026', '2026-01-05'],
    ['46037', '2026-01-15'],
    ['46037.75', '2026-01-15'],
    ['2026-13-01', null],
    ['ayer', null],
  ])('%j ⇒ %j', (v, esperado) => expect(parsearFecha(v, HOY)).toBe(esperado))
})

describe('validar tarjetas', () => {
  const t = (direccion: string, tarjeta: string, descripcion = '') => ({ direccion, tarjeta, descripcion })

  test('válida, fuera de rango, existente, duplicada y domicilio inexistente', () => {
    const r = validar(
      'tarjetas',
      [
        t('roble 1', '4294967295', 'Auto'),
        t('roble 1', '4294967296'),
        t('roble 1', '555'),
        t('roble 1', '4294967295'),
        t('nada', '7'),
        t('roble 1', '12a'),
        t('', '8'),
      ],
      snap(),
      HOY,
    )
    expect(r.map((x) => [x.estado, x.motivo])).toEqual([
      ['crear', undefined],
      ['error', 'Número de tarjeta inválido (decimal de 0 a 4294967295)'],
      ['omitir', 'La tarjeta ya existe'],
      ['error', 'Tarjeta duplicada en el archivo'],
      ['error', 'El domicilio no existe'],
      ['error', 'Número de tarjeta inválido (decimal de 0 a 4294967295)'],
      ['error', 'La dirección es obligatoria'],
    ])
    expect(r[0].datos).toEqual({ direccion: 'ROBLE 1', domicilioId: 10, numero: '4294967295', descripcion: 'Auto' })
  })

  test('una fila con error no reserva el número', () => {
    const r = validar('tarjetas', [t('nada', '9'), t('roble 1', '9')], snap(), HOY)
    expect(r.map((x) => x.estado)).toEqual(['error', 'crear'])
  })

  test('respeta el tope de tarjetas contando las filas anteriores del archivo', () => {
    const r = validar(
      'tarjetas',
      [t('roble 1', '1'), t('roble 1', 'x'), t('roble 1', '2'), t('roble 1', '3')],
      snap({ limites: { maxResidentes: 5, maxTarjetas: 3, maxControles: 2 } }),
      HOY,
    )
    expect(r.map((x) => [x.estado, x.motivo])).toEqual([
      ['crear', undefined],
      ['error', 'Número de tarjeta inválido (decimal de 0 a 4294967295)'],
      ['crear', undefined],
      ['error', 'El domicilio ya tiene el máximo de tarjetas (3)'],
    ])
  })

  test('ceros a la izquierda se comparan como número', () => {
    const [r] = validar('tarjetas', [t('roble 1', '0555')], snap(), HOY)
    expect(r.estado).toBe('omitir')
  })
})

describe('validar controles', () => {
  const c = (direccion: string, b: [string, string, string, string]) => ({
    direccion,
    boton1: b[0],
    boton2: b[1],
    boton3: b[2],
    boton4: b[3],
    descripcion: '',
  })

  test('estados', () => {
    const r = validar(
      'controles',
      [
        c('roble 1', ['', '300', '', '400']),
        c('roble 1', ['', '', '', '']),
        c('roble 1', ['200', '100', '', '']),
        c('roble 1', ['400', '', '300', '']),
        c('roble 1', ['4294967296', '', '', '']),
        c('nada', ['1', '', '', '']),
        c('roble 1', ['', '', '', '']),
        c('roble 1', ['', '', '', '']),
      ],
      snap(),
      HOY,
    )
    expect(r.map((x) => [x.estado, x.motivo])).toEqual([
      ['crear', undefined],
      ['error', 'Captura el código de al menos un botón'],
      ['omitir', 'El control ya existe en el domicilio'],
      ['error', 'Control duplicado en el archivo'],
      ['error', 'Código RF inválido en botón 1 (decimal de 0 a 4294967295)'],
      ['error', 'El domicilio no existe'],
      ['error', 'Captura el código de al menos un botón'],
      ['error', 'Captura el código de al menos un botón'],
    ])
    expect(r[0].datos).toEqual({
      direccion: 'ROBLE 1',
      domicilioId: 10,
      botones: [
        { boton: 1, rf_code: 300 },
        { boton: 3, rf_code: 400 },
      ],
      descripcion: null,
    })
  })

  test('respeta el tope de controles contando los existentes y los anteriores del archivo', () => {
    const r = validar(
      'controles',
      [c('roble 1', ['1', '', '', '']), c('roble 1', ['2', '', '', ''])],
      snap({ limites: { maxResidentes: 5, maxTarjetas: 5, maxControles: 2 } }),
      HOY,
    )
    expect(r.map((x) => [x.estado, x.motivo])).toEqual([
      ['crear', undefined],
      ['error', 'El domicilio ya tiene el máximo de controles (2)'],
    ])
  })
})
