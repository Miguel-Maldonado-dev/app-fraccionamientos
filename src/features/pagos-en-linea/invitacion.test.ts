import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
const { admin } = vi.hoisted(() => ({ admin: { inv: null as unknown, cuenta: null as unknown, frac: null as unknown } }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (t: string) => {
      const q = {
        select: () => q,
        eq: () => q,
        maybeSingle: async () => ({
          data: t === 'stripe_invitaciones' ? admin.inv : t === 'stripe_cuentas' ? admin.cuenta : admin.frac,
          error: null,
        }),
      }
      return q
    },
  }),
}))

import { validarInvitacion } from './invitacion'

const futuro = () => new Date(Date.now() + 3600_000).toISOString()

describe('validarInvitacion', () => {
  beforeEach(() => {
    admin.inv = { id: 7, fraccionamiento_id: 3, expira_at: futuro(), usada_at: null }
    admin.cuenta = null
    admin.frac = { nombre: 'Lago Amadeo' }
  })

  it('vigente: devuelve el fraccionamiento', async () => {
    expect(await validarInvitacion('t')).toEqual({ estado: 'ok', invitacionId: 7, fraccionamientoId: 3, nombre: 'Lago Amadeo' })
  })
  it('vencida', async () => {
    admin.inv = { id: 7, fraccionamiento_id: 3, expira_at: new Date(Date.now() - 1000).toISOString(), usada_at: null }
    expect(await validarInvitacion('t')).toEqual({ estado: 'invalida' })
  })
  it('usada o inexistente', async () => {
    admin.inv = { id: 7, fraccionamiento_id: 3, expira_at: futuro(), usada_at: new Date().toISOString() }
    expect(await validarInvitacion('t')).toEqual({ estado: 'invalida' })
    admin.inv = null
    expect(await validarInvitacion('t')).toEqual({ estado: 'invalida' })
  })
  it('fraccionamiento que ya tiene cuenta', async () => {
    admin.cuenta = { cuenta_id: 'acct_1' }
    expect(await validarInvitacion('t')).toEqual({ estado: 'ya_conectado' })
  })
})
