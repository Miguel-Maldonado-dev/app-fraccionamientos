import { beforeEach, describe, expect, test, vi } from 'vitest'
import { MSG_NO_PERMISO } from '@/lib/auth/run-action'
import { AuthorizationError, requireSuperAdmin } from '@/lib/auth/require-role'
import { createClient } from '@/lib/supabase/server'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { instalacionDe, recalcularPermisos } from '@/features/sincronizacion/cola'
import { guardarRecargoConsola, guardarTipoCuotaConsola } from './actions'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/features/residentes/telefono-acceso', () => ({ registrarTelefonosDomicilio: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ admin: true }) }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require-role', async (orig) => ({
  ...(await orig<typeof import('@/lib/auth/require-role')>()),
  requireSuperAdmin: vi.fn(),
}))
vi.mock('@/features/sincronizacion/cola', () => ({ encolar: vi.fn(), instalacionDe: vi.fn(), recalcularPermisos: vi.fn() }))
vi.mock('@/features/sincronizacion/disparar', () => ({ dispararSincronizacion: vi.fn() }))

const input = {
  nombre: 'Mensual',
  importe: '500',
  medios: ['tarjeta' as const],
  perfilCorrienteId: '',
  perfilCorrienteNombre: '',
  perfilMorosoId: '',
  perfilMorosoNombre: '',
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(instalacionDe).mockResolvedValue(null)
  vi.mocked(recalcularPermisos).mockResolvedValue(0)
})

describe('guardarTipoCuotaConsola', () => {
  test('sin ser super admin ⇒ sin permiso y sin tocar la base', async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await guardarTipoCuotaConsola(9, null, input)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('super admin: crea el tipo de cuota en el fraccionamiento indicado', async () => {
    vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 'sa', email: 'x@y.z' })
    const dup = fakeQuery({ data: [] })
    const insert = fakeQuery({ data: { id: 5 } })
    const acceso = fakeQuery()
    vi.mocked(createClient).mockResolvedValue(
      fakeSupabase({ conceptos_pago: [dup, insert], concepto_pago_acceso: acceso }) as never,
    )
    expect((await guardarTipoCuotaConsola(9, null, input)).ok).toBe(true)
    expect(callsOf(dup, 'eq')).toContainEqual({ method: 'eq', args: ['fraccionamiento_id', 9] })
    expect((callsOf(insert, 'insert')[0].args[0] as { fraccionamiento_id: number }).fraccionamiento_id).toBe(9)
  })
})

describe('guardarRecargoConsola', () => {
  const recargo = { nombre: 'Recargo mora', importe: '100' }

  test('sin ser super admin ⇒ sin permiso y sin tocar la base', async () => {
    vi.mocked(requireSuperAdmin).mockRejectedValue(new AuthorizationError('FORBIDDEN'))
    expect(await guardarRecargoConsola(9, 'recargos', null, recargo)).toEqual({ ok: false, error: MSG_NO_PERMISO })
    expect(createClient).not.toHaveBeenCalled()
  })

  test('super admin: crea el recargo en el fraccionamiento indicado', async () => {
    vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 'sa', email: 'x@y.z' })
    const dup = fakeQuery({ data: [] })
    const insert = fakeQuery({ data: { id: 5 } })
    vi.mocked(createClient).mockResolvedValue(fakeSupabase({ conceptos_recargo: [dup, insert] }) as never)
    expect((await guardarRecargoConsola(9, 'recargos', null, recargo)).ok).toBe(true)
    expect(callsOf(dup, 'eq')).toContainEqual({ method: 'eq', args: ['fraccionamiento_id', 9] })
    expect(callsOf(insert, 'insert')[0].args[0]).toMatchObject({ fraccionamiento_id: 9, monto_recargo: 100 })
  })

  test('otro catálogo ⇒ rechazado sin tocar la base', async () => {
    vi.mocked(requireSuperAdmin).mockResolvedValue({ id: 'sa', email: 'x@y.z' })
    expect((await guardarRecargoConsola(9, 'extras', null, recargo)).ok).toBe(false)
    expect(createClient).not.toHaveBeenCalled()
  })
})
