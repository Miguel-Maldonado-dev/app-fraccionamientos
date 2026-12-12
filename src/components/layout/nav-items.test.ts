import { KeyRound, Settings } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { navItemsPara, visibleNavItems } from './nav-items'

const LABELS = [
  'Inicio',
  'Domicilios',
  'Residentes',
  'Accesos',
  'Cuotas',
  'Pagos',
  'Movimientos Financieros',
  'Reportes',
  'Usuarios',
  'Configuración',
]

describe('visibleNavItems', () => {
  it('Comite ve 7 ítems sin /usuarios, /configuracion ni /accesos', () => {
    const items = visibleNavItems('comite')
    expect(items).toHaveLength(7)
    expect(items.map((i) => i.href)).not.toContain('/accesos')
    expect(items.map((i) => i.href)).not.toContain('/usuarios')
    expect(items.map((i) => i.href)).not.toContain('/configuracion')
  })

  it('Tesorero ve Accesos con KeyRound', () => {
    const item = visibleNavItems('tesorero').find((i) => i.href === '/accesos')
    expect(item?.label).toBe('Accesos')
    expect(item?.icon).toBe(KeyRound)
  })

  it('Administrador ve 10 ítems en el orden esperado', () => {
    const items = visibleNavItems('administrador')
    expect(items).toHaveLength(10)
    expect(items.map((i) => i.label)).toEqual(LABELS)
  })

  it('Configuración usa el ícono de engrane', () => {
    const item = visibleNavItems('administrador').find((i) => i.href === '/configuracion')
    expect(item?.icon).toBe(Settings)
  })

  it('sin rol ve solo los ítems públicos', () => {
    expect(visibleNavItems(null).map((i) => i.href)).toEqual(['/', '/domicilios'])
  })

  it('Vigilancia ve solo Inicio, Domicilios y Aperturas', () => {
    expect(visibleNavItems('vigilancia').map((i) => [i.label, i.href])).toEqual([
      ['Inicio', '/'],
      ['Domicilios', '/domicilios'],
      ['Aperturas', '/aperturas'],
    ])
  })

  it('Aperturas es solo de vigilancia', () => {
    for (const rol of ['administrador', 'tesorero', 'comite'] as const) {
      expect(visibleNavItems(rol).map((i) => i.href)).not.toContain('/aperturas')
    }
  })
})

describe('navItemsPara', () => {
  it('plataforma devuelve Inicio y Fraccionamientos', () => {
    expect(navItemsPara('plataforma', null).map((i) => [i.label, i.href])).toEqual([
      ['Inicio', '/admin'],
      ['Fraccionamientos', '/admin/fraccionamientos'],
    ])
  })

  it('solo el super admin ve Usuarios de consola; soporte no', () => {
    expect(navItemsPara('plataforma', null, 'super_admin').map((i) => i.href)).toEqual([
      '/admin',
      '/admin/fraccionamientos',
      '/admin/cobranza',
      '/admin/usuarios',
      '/admin/configuracion',
    ])
    expect(navItemsPara('plataforma', null, 'soporte').map((i) => i.href)).not.toContain('/admin/usuarios')
    expect(navItemsPara('plataforma', null, 'soporte').map((i) => i.href)).not.toContain('/admin/configuracion')
  })

  it('soporte no ve Cobranza; cobranza solo ve Cobranza', () => {
    expect(navItemsPara('plataforma', null, 'soporte').map((i) => i.href)).toEqual(['/admin', '/admin/fraccionamientos'])
    expect(navItemsPara('plataforma', null, 'cobranza').map((i) => [i.label, i.href])).toEqual([
      ['Cobranza', '/admin/cobranza'],
    ])
  })

  it('fraccionamiento devuelve los ítems según el rol', () => {
    expect(navItemsPara('fraccionamiento', 'comite')).toHaveLength(7)
  })
})
