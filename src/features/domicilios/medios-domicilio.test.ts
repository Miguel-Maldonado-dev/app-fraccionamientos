import { describe, expect, it, vi } from 'vitest'
import { mediosDeDomicilio } from './medios-domicilio'

const cliente = (res: { data: unknown; error: { message: string } | null }) => {
  const rpc = vi.fn(async () => res)
  return { rpc, client: { rpc } as never }
}

describe('mediosDeDomicilio', () => {
  it('devuelve el arreglo del rpc medios_domicilio', async () => {
    const { rpc, client } = cliente({ data: ['qr', 'pin'], error: null })
    expect(await mediosDeDomicilio(client, 7)).toEqual(['qr', 'pin'])
    expect(rpc).toHaveBeenCalledWith('medios_domicilio', { p_domicilio_id: 7 })
  })

  it('devuelve [] cuando data es null', async () => {
    expect(await mediosDeDomicilio(cliente({ data: null, error: null }).client, 7)).toEqual([])
  })

  it('lanza con el mensaje del error', async () => {
    await expect(mediosDeDomicilio(cliente({ data: null, error: { message: 'boom' } }).client, 7)).rejects.toThrow('boom')
  })
})
