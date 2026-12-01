import { expect, test } from 'vitest'
import { callsOf, fakeQuery, fakeSupabase } from '@/test/fake-query'
import { listPagosEnLinea, listUsuariosReporte } from './queries'

test('listUsuariosReporte filtra por rol administrador y tesorero', async () => {
  const users = fakeQuery({ data: [{ id: 'u1', user_name: 'Ana' }, { id: null, user_name: 'X' }] })
  const supabase = fakeSupabase({ users_info: users })

  const r = await listUsuariosReporte(supabase as never)

  expect(r).toEqual([{ id: 'u1', user_name: 'Ana' }])
  expect(callsOf(users, 'in')[0].args).toEqual(['rol', ['administrador', 'tesorero']])
})

test('listPagosEnLinea lee la vista con el rango de fechas', async () => {
  const q = fakeQuery({ data: [{ clave: 'p1' }] })
  const supabase = fakeSupabase({ reporte_pagos_en_linea: q })

  const r = await listPagosEnLinea(supabase as never, { inicio: '2026-01-01', fin: '2026-01-31' })

  expect(r).toEqual([{ clave: 'p1' }])
  expect(callsOf(q, 'gte')[0].args).toEqual(['fecha_pago', '2026-01-01'])
  expect(callsOf(q, 'lte')[0].args).toEqual(['fecha_pago', '2026-01-31'])
  expect(callsOf(q, 'eq')).toEqual([])
})

test('listPagosEnLinea lanza si falla la lectura', async () => {
  const supabase = fakeSupabase({ reporte_pagos_en_linea: fakeQuery({ error: { message: 'x' } }) })
  await expect(listPagosEnLinea(supabase as never, { inicio: '2026-01-01', fin: '2026-01-31' })).rejects.toThrow(
    'No se pudieron leer los pagos en línea',
  )
})
