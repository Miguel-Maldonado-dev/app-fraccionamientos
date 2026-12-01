import { beforeEach, describe, expect, test, vi } from 'vitest'
import { requireSuperAdmin } from '@/lib/auth/require-role'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import * as api from '@/lib/access-core'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { MSG_SINCRONIZACION_EN_CURSO } from './messages'
import { crearTitularVigilancia, guardarPerfilVigilancia } from './vigilancia-actions'
import { estadoVigilancia } from './vigilancia'

vi.mock('server-only', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require-role', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/require-role')>()),
  requireSuperAdmin: vi.fn(),
}))
vi.mock('@/lib/access-core', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/access-core')>()),
  crearTitular: vi.fn(),
  obtenerTitular: vi.fn(),
  borrarTitular: vi.fn(),
  listarPerfiles: vi.fn(),
  asignarTitulares: vi.fn(),
}))

const fila = (extra: object = {}) => ({
  instalacion_id: 'inst',
  titular_vigilancia_id: null,
  perfil_vigilancia_id: null,
  ...extra,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 's', email: 's@x.c' } as never)
  usarLease(true)
})

/** Cliente service-role cuyo `adquirir_sincronizacion` devuelve `tomado`. */
function usarLease(tomado: boolean) {
  const rpc = vi.fn(async (nombre: string) =>
    nombre === 'adquirir_sincronizacion' ? { data: tomado, error: null } : { data: null, error: null },
  )
  vi.mocked(createAdminClient).mockReturnValue({ rpc } as never)
  return rpc
}

describe('crearTitularVigilancia', () => {
  test('crea el titular persona "Vigilancia WEADMI" y guarda el id', async () => {
    const lectura = fakeQuery({ data: fila() })
    const update = fakeQuery({ data: [{ titular_vigilancia_id: 't-1' }] })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [lectura, update] }) as never)
    vi.mocked(api.crearTitular).mockResolvedValue({ id: 't-1' })
    expect(await crearTitularVigilancia(5)).toEqual({ ok: true, data: { id: 't-1' } })
    expect(api.crearTitular).toHaveBeenCalledWith(
      'inst',
      { kind: 'persona', name: 'Vigilancia WEADMI' },
      expect.stringMatching(/^titular-vigilancia:5:inst:[0-9a-f-]{36}$/),
    )
    expect(callsOf(update, 'update')[0].args).toEqual([{ titular_vigilancia_id: 't-1' }])
    expect(callsOf(update, 'is')[0].args).toEqual(['titular_vigilancia_id', null])
  })

  test('idempotente: si ya hay titular y existe en access-core no crea otro', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ fraccionamientos: fakeQuery({ data: fila({ titular_vigilancia_id: 't-0' }) }) }) as never,
    )
    vi.mocked(api.obtenerTitular).mockResolvedValue({ id: 't-0' })
    expect(await crearTitularVigilancia(5)).toEqual({ ok: true, data: { id: 't-0' } })
    expect(api.obtenerTitular).toHaveBeenCalledWith('inst', 't-0')
    expect(api.crearTitular).not.toHaveBeenCalled()
  })

  test('si el titular guardado ya no existe en access-core (404), lo limpia y crea otro', async () => {
    const lectura = fakeQuery({ data: fila({ titular_vigilancia_id: 't-viejo', perfil_vigilancia_id: 'p-1' }) })
    const limpiar = fakeQuery({ data: null })
    const update = fakeQuery({ data: [{ titular_vigilancia_id: 't-nuevo' }] })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [lectura, limpiar, update] }) as never)
    vi.mocked(api.obtenerTitular).mockRejectedValueOnce(new api.AccessCoreError(404, 'not_found', 'No existe'))
    vi.mocked(api.crearTitular).mockResolvedValue({ id: 't-nuevo' })
    expect(await crearTitularVigilancia(5)).toEqual({ ok: true, data: { id: 't-nuevo' } })
    expect(callsOf(limpiar, 'update')[0].args).toEqual([{ titular_vigilancia_id: null, perfil_vigilancia_id: null }])
    expect(api.crearTitular).toHaveBeenCalledTimes(1)
  })

  test('si otro intento guardó primero, borra en access-core el titular sobrante', async () => {
    const lectura = fakeQuery({ data: fila() })
    const update = fakeQuery({ data: [] })
    const releer = fakeQuery({ data: fila({ titular_vigilancia_id: 't-otro' }) })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [lectura, update, releer] }) as never)
    vi.mocked(api.crearTitular).mockResolvedValue({ id: 't-sobra' })
    expect(await crearTitularVigilancia(5)).toEqual({ ok: true, data: { id: 't-otro' } })
    expect(api.borrarTitular).toHaveBeenCalledWith('inst', 't-sobra', 'titular-vigilancia-sobrante:t-sobra')
  })

  test('sin instalación no llama a access-core', async () => {
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ fraccionamientos: fakeQuery({ data: fila({ instalacion_id: null }) }) }) as never,
    )
    expect(await crearTitularVigilancia(5)).toEqual({ ok: false, error: 'Vincula una instalación de access-core primero.' })
    expect(api.crearTitular).not.toHaveBeenCalled()
  })

  test('error de access-core: mensaje y sin guardar', async () => {
    const lectura = fakeQuery({ data: fila() })
    const update = fakeQuery({ data: [] })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [lectura, update] }) as never)
    vi.mocked(api.crearTitular).mockRejectedValue(new api.AccessCoreError(500, 'x', 'boom'))
    const r = await crearTitularVigilancia(5)
    expect(r).toEqual({ ok: false, error: 'No se pudo sincronizar con access-core. Intenta de nuevo.' })
    expect(callsOf(update, 'update')).toHaveLength(0)
  })
})

describe('guardarPerfilVigilancia', () => {
  const conTitular = () => fakeQuery({ data: fila({ titular_vigilancia_id: 't', perfil_vigilancia_id: 'p-a' }) })

  test('agrega al nuevo perfil y lo quita del anterior sin pisar a otros titulares', async () => {
    const update = fakeQuery({ data: null })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [conTitular(), update] }) as never)
    vi.mocked(api.listarPerfiles).mockResolvedValue([
      { id: 'p-a', name: 'A', holder_ids: ['x', 't'] },
      { id: 'p-b', name: 'B', holder_ids: ['y'] },
      { id: 'p-c', name: 'C', holder_ids: ['z'] },
    ] as never)
    expect(await guardarPerfilVigilancia(5, 'p-b')).toEqual({ ok: true, data: undefined })
    const puts = vi.mocked(api.asignarTitulares).mock.calls
    expect(puts.map((c) => [c[1], c[2]])).toEqual([
      ['p-b', ['y', 't']],
      ['p-a', ['x']],
    ])
    expect(callsOf(update, 'update')[0].args).toEqual([{ perfil_vigilancia_id: 'p-b' }])
  })

  test('si ya está en el perfil no hace PUT', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [conTitular(), fakeQuery()] }) as never)
    vi.mocked(api.listarPerfiles).mockResolvedValue([{ id: 'p-a', name: 'A', holder_ids: ['t'] }] as never)
    expect((await guardarPerfilVigilancia(5, 'p-a')).ok).toBe(true)
    expect(api.asignarTitulares).not.toHaveBeenCalled()
  })

  test('sin titular no llama a access-core', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: fakeQuery({ data: fila() }) }) as never)
    expect(await guardarPerfilVigilancia(5, 'p-a')).toEqual({ ok: false, error: 'Crea el titular de vigilancia primero.' })
    expect(api.listarPerfiles).not.toHaveBeenCalled()
  })

  test('perfil inexistente: error sin PUT', async () => {
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: conTitular() }) as never)
    vi.mocked(api.listarPerfiles).mockResolvedValue([{ id: 'p-a', name: 'A', holder_ids: [] }] as never)
    expect((await guardarPerfilVigilancia(5, 'p-z')).ok).toBe(false)
    expect(api.asignarTitulares).not.toHaveBeenCalled()
  })

  test('hace el PUT con el lease del fraccionamiento y lo libera con el mismo token', async () => {
    const rpc = usarLease(true)
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [conTitular(), fakeQuery()] }) as never)
    vi.mocked(api.listarPerfiles).mockResolvedValue([{ id: 'p-b', name: 'B', holder_ids: [] }] as never)
    vi.mocked(api.asignarTitulares).mockImplementation(async () => {
      // El lease ya está tomado y aún no se libera.
      expect(rpc.mock.calls.map((c) => c[0])).toEqual(['adquirir_sincronizacion'])
      return undefined as never
    })
    expect((await guardarPerfilVigilancia(5, 'p-b')).ok).toBe(true)
    const [[n1, a1], [n2, a2]] = rpc.mock.calls as unknown as [string, { p_fraccionamiento_id: number; p_token: string }][]
    expect([n1, n2]).toEqual(['adquirir_sincronizacion', 'liberar_sincronizacion'])
    expect(a1.p_fraccionamiento_id).toBe(5)
    expect(a2).toEqual({ p_fraccionamiento_id: 5, p_token: a1.p_token })
  })

  test('lease tomado por la sincronización: aviso sin tocar access-core', async () => {
    const rpc = usarLease(false)
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: conTitular() }) as never)
    expect(await guardarPerfilVigilancia(5, 'p-b')).toEqual({ ok: false, error: MSG_SINCRONIZACION_EN_CURSO })
    expect(api.listarPerfiles).not.toHaveBeenCalled()
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['adquirir_sincronizacion'])
  })

  test('PUT fallido: error, no guarda el perfil y libera el lease', async () => {
    const rpc = usarLease(true)
    const update = fakeQuery()
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ fraccionamientos: [conTitular(), update] }) as never)
    vi.mocked(api.listarPerfiles).mockResolvedValue([{ id: 'p-b', name: 'B', holder_ids: [] }] as never)
    vi.mocked(api.asignarTitulares).mockRejectedValue(new api.AccessCoreError(503, 'x', 'caído'))
    expect(await guardarPerfilVigilancia(5, 'p-b')).toEqual({
      ok: false,
      error: 'No se pudo sincronizar con access-core. Intenta de nuevo.',
    })
    expect(callsOf(update, 'update')).toHaveLength(0)
    expect(rpc.mock.calls.map((c) => c[0])).toEqual(['adquirir_sincronizacion', 'liberar_sincronizacion'])
  })
})

describe('estadoVigilancia', () => {
  test('titular guardado que ya no existe en access-core: titular-perdido', async () => {
    const noExiste = new api.AccessCoreError(404, 'not_found', 'No existe')
    vi.mocked(api.obtenerTitular).mockRejectedValueOnce(noExiste).mockRejectedValueOnce(noExiste)
    expect(await estadoVigilancia('inst', 't', 'p')).toBe('titular-perdido')
    expect(await estadoVigilancia('inst', 't', null)).toBe('titular-perdido')
  })

  test('sin titular o perfil: sin configurar, sin llamar a access-core', async () => {
    expect(await estadoVigilancia('inst', null, 'p')).toBe('sin-configurar')
    expect(await estadoVigilancia('inst', 't', null)).toBe('sin-configurar')
    expect(api.listarPerfiles).not.toHaveBeenCalled()
  })

  test('listo solo si el titular está únicamente en su perfil', async () => {
    vi.mocked(api.listarPerfiles).mockResolvedValue([
      { id: 'p', name: 'P', holder_ids: ['t'] },
      { id: 'q', name: 'Q', holder_ids: [] },
    ] as never)
    expect(await estadoVigilancia('inst', 't', 'p')).toBe('listo')
    expect(await estadoVigilancia('inst', 't', 'q')).toBe('error')
  })

  test('access-core falla: error', async () => {
    vi.mocked(api.listarPerfiles).mockRejectedValue(new Error('red'))
    expect(await estadoVigilancia('inst', 't', 'p')).toBe('error')
  })
})
