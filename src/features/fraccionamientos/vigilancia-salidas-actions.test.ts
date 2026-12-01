import { beforeEach, describe, expect, test, vi } from 'vitest'
import { requireSuperAdmin } from '@/lib/auth/require-role'
import { createClient } from '@/lib/supabase/server'
import * as api from '@/lib/access-core'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { guardarSalidasVigilancia } from './vigilancia-actions'
import { MSG_NOMBRE_SALIDA, MSG_SALIDA_VIGILANCIA_NO_EXISTE, MSG_SALIDAS_REPETIDAS } from './vigilancia-salidas'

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
  listarSalidas: vi.fn(),
}))

function montar(fracc: unknown = { instalacion_id: 'inst', titular_vigilancia_id: null, perfil_vigilancia_id: null }) {
  const lectura = fakeQuery({ data: fracc })
  const borrar = fakeQuery()
  const insertar = fakeQuery()
  vi.mocked(createClient).mockResolvedValue(
    fakeSupabase({ fraccionamientos: lectura, vigilancia_salidas: [borrar, insertar] }) as never,
  )
  return { borrar, insertar }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 's', email: 's@x.c' } as never)
  vi.mocked(api.listarSalidas).mockResolvedValue([{ id: 's-1' }, { id: 's-2' }] as never)
})

describe('guardarSalidasVigilancia', () => {
  test('reemplaza la configuración en el orden recibido', async () => {
    const q = montar()
    const r = await guardarSalidasVigilancia(5, [
      { salidaId: 's-2', nombre: ' Pluma ' },
      { salidaId: 's-1', nombre: 'Peatonal' },
    ])
    expect(r).toEqual({ ok: true, data: undefined })
    expect(api.listarSalidas).toHaveBeenCalledWith('inst')
    expect(callsOf(q.borrar, 'eq')[0].args).toEqual(['fraccionamiento_id', 5])
    expect(callsOf(q.insertar, 'insert')[0].args[0]).toEqual([
      { fraccionamiento_id: 5, salida_id: 's-2', nombre: 'Pluma', orden: 0 },
      { fraccionamiento_id: 5, salida_id: 's-1', nombre: 'Peatonal', orden: 1 },
    ])
  })

  test('lista vacía: solo borra, sin consultar access-core', async () => {
    const q = montar()
    expect(await guardarSalidasVigilancia(5, [])).toEqual({ ok: true, data: undefined })
    expect(api.listarSalidas).not.toHaveBeenCalled()
    expect(callsOf(q.borrar, 'delete')).toHaveLength(1)
    expect(callsOf(q.insertar, 'insert')).toHaveLength(0)
  })

  test('salida que no existe en la instalación: rechaza sin escribir', async () => {
    const q = montar()
    expect(await guardarSalidasVigilancia(5, [{ salidaId: 's-9', nombre: 'X' }])).toEqual({
      ok: false,
      error: MSG_SALIDA_VIGILANCIA_NO_EXISTE,
    })
    expect(callsOf(q.borrar, 'delete')).toHaveLength(0)
  })

  test.each([
    [[{ salidaId: 's-1', nombre: '  ' }], MSG_NOMBRE_SALIDA],
    [[{ salidaId: 's-1', nombre: 'x'.repeat(41) }], MSG_NOMBRE_SALIDA],
    [[{ salidaId: 's-1', nombre: 'A' }, { salidaId: 's-1', nombre: 'B' }], MSG_SALIDAS_REPETIDAS],
  ])('validación %#', async (items, error) => {
    montar()
    expect(await guardarSalidasVigilancia(5, items)).toEqual({ ok: false, error })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('sin instalación: rechaza', async () => {
    montar({ instalacion_id: null })
    const r = await guardarSalidasVigilancia(5, [{ salidaId: 's-1', nombre: 'A' }])
    expect(r.ok).toBe(false)
    expect(api.listarSalidas).not.toHaveBeenCalled()
  })

  test('solo super admin', async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new Error('NEXT_REDIRECT'))
    expect((await guardarSalidasVigilancia(5, [])).ok).toBe(false)
    expect(createClient).not.toHaveBeenCalled()
  })
})
