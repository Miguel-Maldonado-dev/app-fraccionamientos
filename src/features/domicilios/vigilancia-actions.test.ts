import { beforeEach, describe, expect, test, vi } from 'vitest'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { createAdminClient } from '@/lib/supabase/admin'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { verTelefonoVigilancia } from './vigilancia-actions'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', () => ({ getCurrentUser: vi.fn() }))

const guardia = { id: 'g1', email: 'g@b.c', userName: 'Gus', roleName: 'vigilancia', isActive: true, fraccionamientoId: 5 }

function montar({ dom = { id: 9 } as unknown, count = 0, residente = { id: 3, telefono: '6141234567' } as unknown } = {}) {
  const domicilios = fakeQuery({ data: dom })
  const conteo = fakeQuery({ count })
  const insert = fakeQuery()
  const residentes = fakeQuery({ data: residente })
  const db = fakeSupabase({ domicilios, residentes, consultas_telefono_vigilancia: [conteo, insert] })
  vi.mocked(createAdminClient).mockReturnValue(db as never)
  return { domicilios, conteo, insert, residentes }
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(getCurrentUser).mockResolvedValue(guardia as never)
})

describe('verTelefonoVigilancia', () => {
  test('otro rol: sin permiso y sin consultar', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({ ...guardia, roleName: 'administrador' } as never)
    expect(await verTelefonoVigilancia(9)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createAdminClient).not.toHaveBeenCalled()
  })

  test('devuelve el teléfono, filtra por su fraccionamiento y registra la consulta', async () => {
    const q = montar()
    expect(await verTelefonoVigilancia(9)).toEqual({ ok: true, data: { telefono: '6141234567' } })
    expect(callsOf(q.domicilios, 'eq').map((c) => c.args)).toEqual([['id', 9], ['fraccionamiento_id', 5]])
    expect(callsOf(q.conteo, 'eq')[0].args).toEqual(['user_id', 'g1'])
    expect(callsOf(q.conteo, 'gte')[0].args[0]).toBe('created_at')
    expect(callsOf(q.insert, 'insert')[0].args[0]).toEqual({
      fraccionamiento_id: 5, user_id: 'g1', domicilio_id: 9, residente_id: 3,
    })
  })

  test('domicilio de otro fraccionamiento: no encontrado, sin registro', async () => {
    const q = montar({ dom: null })
    const r = await verTelefonoVigilancia(9)
    expect(r.ok).toBe(false)
    expect(callsOf(q.insert, 'insert')).toHaveLength(0)
  })

  test('límite de 30 por hora', async () => {
    const q = montar({ count: 30 })
    expect(await verTelefonoVigilancia(9)).toEqual({ ok: false, error: 'Has consultado demasiados teléfonos, espera un momento' })
    expect(callsOf(q.insert, 'insert')).toHaveLength(0)
    expect(callsOf(q.residentes, 'select')).toHaveLength(0)
  })

  test('29 consultas todavía pasa', async () => {
    montar({ count: 29 })
    expect((await verTelefonoVigilancia(9)).ok).toBe(true)
  })

  test('sin residente principal o sin teléfono', async () => {
    montar({ residente: null })
    expect(await verTelefonoVigilancia(9)).toEqual({ ok: false, error: 'Sin teléfono registrado' })
    montar({ residente: { id: 3, telefono: ' ' } })
    expect(await verTelefonoVigilancia(9)).toEqual({ ok: false, error: 'Sin teléfono registrado' })
  })
})
