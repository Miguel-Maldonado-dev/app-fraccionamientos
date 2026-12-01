// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { tarea } from './test-helpers'

vi.mock('server-only', () => ({}))

import { etapaDe, planificarVuelta } from './etapas'

const ids = (plan: Map<string, { id: string }[]>, etapa: string) => plan.get(etapa)!.map((t) => t.id)

describe('etapaDe', () => {
  it('clasifica por entidad y operación', () => {
    expect(etapaDe(tarea({ entidad: 'domicilio', operacion: 'borrar' }))).toBe('titulares')
    expect(etapaDe(tarea({ entidad: 'domicilio', operacion: 'asignar' }))).toBe('permisos')
    expect(etapaDe(tarea({ entidad: 'tarjeta', operacion: 'crear' }))).toBe('tarjetas')
    expect(etapaDe(tarea({ entidad: 'control', operacion: 'actualizar' }))).toBe('controles')
    expect(etapaDe(tarea({ entidad: 'domicilio', operacion: 'reconciliar' }))).toBe('individual')
    expect(etapaDe(tarea({ entidad: 'pin', operacion: 'fijar' }))).toBe('individual')
    expect(etapaDe(tarea({ entidad: 'telefono', operacion: 'crear' }))).toBe('telefonos')
  })

  it('telefonos va después de controles', async () => {
    const { ETAPAS } = await import('./etapas')
    expect(ETAPAS.indexOf('telefonos')).toBe(ETAPAS.indexOf('controles') + 1)
  })
})

describe('planificarVuelta', () => {
  it('con el mismo created_at, el crear va primero aunque llegue después (no se atora)', () => {
    const mismo = '2026-11-11T10:00:00.000Z'
    const asignar = tarea({ entidad: 'domicilio', operacion: 'asignar', created_at: mismo })
    const reconciliar = tarea({ entidad: 'domicilio', operacion: 'reconciliar', created_at: mismo })
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', created_at: mismo })
    // Antes de existir el titular solo el crear está listo; los demás se planean por `creandose`.
    const plan = planificarVuelta([asignar, reconciliar, crear], () => true)
    expect(ids(plan, 'titulares')).toEqual([crear.id])
    expect(ids(plan, 'permisos')).toEqual([asignar.id])
    expect(ids(plan, 'individual')).toEqual([reconciliar.id])
  })

  it('un domicilio crear entra aunque una tarea anterior de su domicilio no esté lista', () => {
    const tarjeta = tarea({ entidad: 'tarjeta', operacion: 'crear', created_at: '2026-11-11T10:00:01.000Z' })
    const crear = tarea({ entidad: 'domicilio', operacion: 'crear', created_at: '2026-11-11T10:00:02.000Z' })
    const plan = planificarVuelta([tarjeta, crear], (t) => t.id === crear.id)
    expect(ids(plan, 'titulares')).toEqual([crear.id])
    expect(ids(plan, 'tarjetas')).toEqual([])
  })

  it('un borrar posterior a un pin:fijar del mismo domicilio espera a la siguiente vuelta', () => {
    const t1 = tarea({ entidad: 'pin', operacion: 'fijar', created_at: '2026-11-11T10:00:01.000Z' })
    const t2 = tarea({ entidad: 'domicilio', operacion: 'borrar', created_at: '2026-11-11T10:00:02.000Z' })
    const plan = planificarVuelta([t2, t1], () => true)
    expect(ids(plan, 'titulares')).toEqual([])
    expect(ids(plan, 'individual')).toEqual([t1.id])
    expect(ids(planificarVuelta([t2], () => true), 'titulares')).toEqual([t2.id])
  })

  it('crear, tarjeta y control del mismo domicilio entran en la misma vuelta', () => {
    const c = tarea({ entidad: 'domicilio', operacion: 'crear', created_at: '2026-11-11T10:00:01.000Z' })
    const tj = tarea({ entidad: 'tarjeta', operacion: 'crear', created_at: '2026-11-11T10:00:02.000Z' })
    const ct = tarea({ entidad: 'control', operacion: 'crear', created_at: '2026-11-11T10:00:03.000Z' })
    const plan = planificarVuelta([c, tj, ct], () => true)
    expect(ids(plan, 'titulares')).toEqual([c.id])
    expect(ids(plan, 'tarjetas')).toEqual([tj.id])
    expect(ids(plan, 'controles')).toEqual([ct.id])
  })

  it('una tarea no lista no entra ni las posteriores de su domicilio; otros domicilios sí', () => {
    const a = tarea({ entidad: 'tarjeta', operacion: 'crear', created_at: '2026-11-11T10:00:01.000Z' })
    const b = tarea({ entidad: 'control', operacion: 'crear', created_at: '2026-11-11T10:00:02.000Z' })
    const otro = tarea({ entidad: 'tarjeta', operacion: 'crear', domicilio_id: 2, created_at: '2026-11-11T10:00:03.000Z' })
    const sinDom = tarea({ entidad: 'pin', operacion: 'fijar', domicilio_id: null, created_at: '2026-11-11T10:00:00.000Z' })
    const plan = planificarVuelta([a, b, otro, sinDom], (t) => t.id !== a.id)
    expect(ids(plan, 'tarjetas')).toEqual([otro.id])
    expect(ids(plan, 'controles')).toEqual([])
    expect(ids(plan, 'individual')).toEqual([sinDom.id])
  })
})
