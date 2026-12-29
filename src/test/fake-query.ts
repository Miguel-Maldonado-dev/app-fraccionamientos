import { vi, type Mock } from 'vitest'

export type FakeCall = { method: string; args: unknown[] }
export type FakeResult = { data: unknown; error: unknown; count: number | null }

type Chain = { [method: string]: (...args: unknown[]) => FakeQuery }

/** Query builder falso: cualquier método encadena y registra la llamada; `await` resuelve el resultado. */
export type FakeQuery = Chain & PromiseLike<FakeResult> & { readonly calls: FakeCall[] }

/** Propiedades que inspeccionan Vitest/pretty-format; no deben parecer métodos del builder. */
const NOT_METHODS = new Set(['asymmetricMatch', 'toJSON', 'nodeType'])

export function fakeQuery(result: { data?: unknown; error?: unknown; count?: number | null } = {}): FakeQuery {
  const resolved: FakeResult = {
    data: result.data ?? null,
    error: result.error ?? null,
    count: result.count ?? null,
  }
  const calls: FakeCall[] = []

  const query: FakeQuery = new Proxy({} as FakeQuery, {
    get(_target, prop) {
      if (prop === 'calls') return calls
      if (prop === 'then') {
        return (onFulfilled?: (value: FakeResult) => unknown, onRejected?: (reason: unknown) => unknown) =>
          Promise.resolve(resolved).then(onFulfilled, onRejected)
      }
      if (typeof prop !== 'string' || !/^[a-z]/.test(prop) || NOT_METHODS.has(prop)) return undefined
      return (...args: unknown[]) => {
        calls.push({ method: prop, args })
        return query
      }
    },
  })
  return query
}

export function callsOf(query: FakeQuery, method: string): FakeCall[] {
  return query.calls.filter((call) => call.method === method)
}

/**
 * Con un arreglo de consultas por tabla, cada `from(tabla)` consume la siguiente y la última se
 * repite: sirve cuando una acción consulta la misma tabla varias veces con resultados distintos.
 */
export function fakeSupabase(
  tables: Record<string, FakeQuery | FakeQuery[]>,
  extra: Partial<{ rpc: Mock; auth: unknown }> = {},
) {
  const usados: Record<string, number> = {}
  const primera = (t: string) => (Array.isArray(tables[t]) ? (tables[t] as FakeQuery[])[0] : (tables[t] as FakeQuery | undefined))
  return {
    from: vi.fn((table: string) => {
      const entry = tables[table]
      if (!entry) throw new Error(`fakeSupabase: tabla "${table}" no configurada`)
      if (!Array.isArray(entry)) return entry
      const i = usados[table] ?? 0
      usados[table] = i + 1
      return entry[Math.min(i, entry.length - 1)]
    }),
    // `medios_domicilio` se deriva de las tablas de tipo de cuota configuradas (domicilio_concepto →
    // concepto_pago_acceso.medios), igual que la función SQL para un domicilio normal.
    rpc: vi.fn(async (nombre: string) => {
      if (nombre !== 'medios_domicilio') return undefined
      const dc = await primera('domicilio_concepto')
      const acc = await primera('concepto_pago_acceso')
      const medios = dc?.data ? ((acc?.data as { medios?: string[] } | null)?.medios ?? []) : []
      return { data: medios, error: null }
    }),
    auth: {} as unknown,
    ...extra,
  }
}
