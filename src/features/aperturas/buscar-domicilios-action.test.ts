import { describe, expect, test, vi } from 'vitest'
import { getCurrentUser } from '@/lib/auth/tenant-context'
import { createClient } from '@/lib/supabase/server'
import { buscarDomiciliosApertura } from './buscar-domicilios-action'

vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))
vi.mock('@/lib/auth/tenant-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/tenant-context')>()),
  getCurrentUser: vi.fn(),
}))

describe('buscarDomiciliosApertura', () => {
  test('lleva esServicio de domicilios_vigilancia a las opciones del selector', async () => {
    vi.mocked(getCurrentUser).mockResolvedValue({
      id: 'g1', email: 'g@x.mx', userName: 'Guardia', roleName: 'vigilancia', isActive: true,
    } as never)
    const fila = { residente_principal: null, telefono_mascara: null, tiene_telefono: false, acceso_activo: true, total: 2 }
    const rpc = vi.fn().mockResolvedValue({
      data: [
        { ...fila, domicilio_id: 1, direccion: 'Basura', es_servicio: true },
        { ...fila, domicilio_id: 2, direccion: 'Lago 1', residente_principal: 'Ana', es_servicio: false },
      ],
      error: null,
    })
    vi.mocked(createClient).mockResolvedValue({ rpc } as never)
    expect(await buscarDomiciliosApertura('a')).toEqual({
      ok: true,
      data: [
        { id: 1, direccion: 'Basura', residente: null, esServicio: true },
        { id: 2, direccion: 'Lago 1', residente: 'Ana', esServicio: false },
      ],
    })
  })
})
