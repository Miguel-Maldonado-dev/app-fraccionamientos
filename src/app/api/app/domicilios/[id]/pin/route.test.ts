// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase, type FakeQuery } from '@/test/fake-query'
import { AccessCoreError, AccessCoreNoConfigurado } from '@/lib/access-core/errores'

const autenticar = vi.fn()
const admin = vi.fn()
const llamar = vi.fn()
vi.mock('server-only', () => ({}))
vi.mock('@/lib/app-auth', async (orig) => ({
  ...(await orig<typeof import('@/lib/app-auth')>()),
  autenticarResidente: (r: Request) => autenticar(r),
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => admin() }))
vi.mock('@/lib/supabase/env', () => ({ SUPABASE_URL: 'http://sb', SUPABASE_KEY: 'anon' }))
vi.mock('@/lib/access-core/http', () => ({ llamar: (...a: unknown[]) => llamar(...a) }))

import { POST } from './route'

const call = (id = '5') => POST(new Request('http://x', { method: 'POST' }), { params: Promise.resolve({ id }) })

let pines: FakeQuery[]
let candado: FakeQuery[]

function escenario({
  principal = true as boolean | null,
  miembro = true,
  mostrarPin = true,
  pinAntes = 0,
  pinBajoCandado = 0,
  instalacion = 'inst-1' as string | null,
  titular = 'tit-1' as string | null,
  candadoError = null as { code: string; message: string } | null,
  guardarFalla = 0,
} = {}) {
  const rpc = vi.fn().mockResolvedValue({ data: { mostrar_pin: mostrarPin }, error: null })
  autenticar.mockResolvedValue({
    ok: true,
    userId: 'u1',
    supabase: {
      ...fakeSupabase({ residentes: fakeQuery({ data: miembro ? { es_principal: principal } : null }) }),
      rpc,
    },
  })
  pines = [
    fakeQuery({ count: pinAntes }),
    fakeQuery({ count: pinBajoCandado }),
    fakeQuery({ error: guardarFalla >= 1 ? { code: 'X', message: 'falla' } : null }),
    fakeQuery({ error: guardarFalla >= 2 ? { code: 'X', message: 'falla' } : null }),
  ]
  candado = [
    fakeQuery({}),
    fakeQuery(candadoError ? { error: candadoError } : { data: { created_at: 'T1' } }),
    fakeQuery({}),
  ]
  admin.mockReturnValue(
    fakeSupabase({
      pines_acceso: pines,
      pin_generaciones: candado,
      domicilios: fakeQuery({
        data: { fraccionamiento_id: 3, titular_id: titular, fraccionamientos: { instalacion_id: instalacion } },
      }),
    }),
  )
}

const cuerpo = async (res: Response) => ({ status: res.status, body: await res.json() })

describe('POST /api/app/domicilios/[id]/pin', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    llamar.mockResolvedValue({ pin: '482913' })
  })

  it('401 sin autenticación', async () => {
    autenticar.mockResolvedValue({ ok: false, status: 401 })
    expect((await call()).status).toBe(401)
    expect(llamar).not.toHaveBeenCalled()
  })

  it('404 id inválido o domicilio ajeno', async () => {
    escenario({ miembro: false })
    expect((await call('abc')).status).toBe(404)
    expect((await call()).status).toBe(404)
    expect(admin).not.toHaveBeenCalled()
  })

  it('403 si no es principal', async () => {
    escenario({ principal: false })
    expect(await cuerpo(await call())).toEqual({
      status: 403,
      body: { error: 'Solo el residente principal puede generar el PIN' },
    })
    expect(admin).not.toHaveBeenCalled()
    expect(llamar).not.toHaveBeenCalled()
  })

  it('409 si ya tiene PIN', async () => {
    escenario({ pinAntes: 1 })
    expect(await cuerpo(await call())).toEqual({ status: 409, body: { error: 'El domicilio ya tiene PIN' } })
    expect(llamar).not.toHaveBeenCalled()
  })

  it('422 si el tipo de cuota no incluye PIN', async () => {
    escenario({ mostrarPin: false })
    expect(await cuerpo(await call())).toEqual({ status: 422, body: { error: 'Tu tipo de cuota no incluye PIN' } })
    expect(llamar).not.toHaveBeenCalled()
  })

  it.each([
    ['sin titular', { titular: null }],
    ['sin instalación', { instalacion: null }],
  ])('422 %s', async (_, opts) => {
    escenario(opts)
    expect(await cuerpo(await call())).toEqual({
      status: 422,
      body: { error: 'El domicilio aún no está sincronizado' },
    })
    expect(llamar).not.toHaveBeenCalled()
  })

  it('409 si otra petición tiene el candado', async () => {
    escenario({ candadoError: { code: '23505', message: 'duplicate' } })
    expect((await call()).status).toBe(409)
    expect(llamar).not.toHaveBeenCalled()
  })

  it('409 si otro principal terminó antes del candado y libera el candado', async () => {
    escenario({ pinBajoCandado: 1 })
    expect(await cuerpo(await call())).toEqual({ status: 409, body: { error: 'El domicilio ya tiene PIN' } })
    expect(llamar).not.toHaveBeenCalled()
    expect(callsOf(candado[2], 'delete')).toHaveLength(1)
  })

  it('201: access-core una vez, guarda y devuelve el PIN', async () => {
    escenario()
    expect(await cuerpo(await call())).toEqual({ status: 201, body: { pin: '482913' } })
    expect(llamar).toHaveBeenCalledTimes(1)
    expect(llamar).toHaveBeenCalledWith('PUT', expect.stringContaining('tit-1/pin'), { cuerpo: { generate: true } })
    expect(callsOf(pines[2], 'insert')[0].args[0]).toEqual({ domicilio_id: 5, fraccionamiento_id: 3, pin: '482913' })
    expect(callsOf(candado[1], 'insert')[0].args[0]).toEqual({ domicilio_id: 5 })
    expect(callsOf(candado[2], 'delete')).toHaveLength(1)
    // Solo libera su propio candado (por created_at).
    expect(callsOf(candado[2], 'eq').map((c) => c.args)).toContainEqual(['created_at', 'T1'])
  })

  it('reintenta una vez si guardar el PIN falla y entonces responde 201', async () => {
    escenario({ guardarFalla: 1 })
    expect(await cuerpo(await call())).toEqual({ status: 201, body: { pin: '482913' } })
    expect(llamar).toHaveBeenCalledTimes(1)
  })

  it('si guardar falla dos veces: 500, registra el domicilio sin el PIN y libera el candado', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    escenario({ guardarFalla: 2 })
    expect((await call()).status).toBe(500)
    const texto = log.mock.calls.flat().join(' ')
    expect(texto).toContain('PIN generado en access-core sin guardar (domicilio 5)')
    expect(texto).not.toContain('482913')
    expect(callsOf(candado[2], 'delete')).toHaveLength(1)
    log.mockRestore()
  })

  it.each([
    ['429', new AccessCoreError(429, 'rate_limited', 'x'), 429, 'Demasiados intentos, espera un momento'],
    ['502 error de API', new AccessCoreError(500, 'x', 'x'), 502, 'No se pudo generar el PIN, intenta de nuevo'],
    ['502 no configurado', new AccessCoreNoConfigurado(), 502, 'No se pudo generar el PIN, intenta de nuevo'],
  ])('access-core %s: no guarda y libera el candado', async (_, err, status, error) => {
    escenario()
    llamar.mockRejectedValue(err)
    expect(await cuerpo(await call())).toEqual({ status, body: { error } })
    expect(callsOf(pines[2], 'insert')).toHaveLength(0)
    expect(callsOf(candado[2], 'delete')).toHaveLength(1)
  })
})
