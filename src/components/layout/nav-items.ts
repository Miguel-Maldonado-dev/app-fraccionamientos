import {
  Banknote,
  BarChart3,
  Home,
  KeyRound,
  Landmark,
  Receipt,
  Settings,
  UserCog,
  Users,
  Building2,
  ShieldCheck,
  DoorOpen,
  type LucideIcon,
} from 'lucide-react'
import { COBRANZA, ROLES, ROLES_CONSULTA, SUPER_ADMIN, type RoleName, type RolPlataforma } from '@/lib/constants'

export type NavItem = { label: string; href: string; icon: LucideIcon; roles?: RoleName[] }

export const NAV_ITEMS: NavItem[] = [
  { label: 'Inicio', href: '/', icon: Home },
  { label: 'Domicilios', href: '/domicilios', icon: Building2 },
  // Pantalla de caseta: solo vigilancia (Task 4 crea la ruta).
  { label: 'Aperturas', href: '/aperturas', icon: DoorOpen, roles: [ROLES.VIGILANCIA] },
  { label: 'Residentes', href: '/residentes', icon: Users, roles: ROLES_CONSULTA },
  { label: 'Accesos', href: '/accesos', icon: KeyRound, roles: [ROLES.ADMINISTRADOR, ROLES.TESORERO] },
  { label: 'Cuotas', href: '/cuotas', icon: Receipt, roles: ROLES_CONSULTA },
  { label: 'Pagos', href: '/pagos', icon: Banknote, roles: ROLES_CONSULTA },
  { label: 'Movimientos Financieros', href: '/movimientos', icon: Landmark, roles: ROLES_CONSULTA },
  { label: 'Reportes', href: '/reportes', icon: BarChart3, roles: ROLES_CONSULTA },
  { label: 'Usuarios', href: '/usuarios', icon: UserCog, roles: [ROLES.ADMINISTRADOR] },
  { label: 'Configuración', href: '/configuracion', icon: Settings, roles: [ROLES.ADMINISTRADOR] },
]

/**
 * Ítems visibles para un rol. Recibe solo el nombre del rol (string serializable)
 * para poder usarse en componentes cliente: los iconos son componentes y no pueden
 * cruzar la frontera servidor→cliente como props.
 */
export function visibleNavItems(roleName: RoleName | null): NavItem[] {
  return NAV_ITEMS.filter((item) => !item.roles || (roleName !== null && item.roles.includes(roleName)))
}

export type VarianteShell = 'fraccionamiento' | 'plataforma'

/** Menú de la consola del super admin. */
export const ADMIN_NAV_ITEMS: NavItem[] = [
  { label: 'Inicio', href: '/admin', icon: Home },
  { label: 'Fraccionamientos', href: '/admin/fraccionamientos', icon: Building2 },
]

/** Solo el super admin (no soporte) administra a los usuarios de la consola. */
export const ADMIN_NAV_USUARIOS: NavItem = { label: 'Usuarios de consola', href: '/admin/usuarios', icon: ShieldCheck }

/** Configuración de la plataforma (tarifa de Stripe): solo el super admin. */
export const ADMIN_NAV_CONFIGURACION: NavItem = { label: 'Configuración', href: '/admin/configuracion', icon: Settings }

/** Cobranza de la plataforma: super admin y cobranza (soporte no). */
export const ADMIN_NAV_COBRANZA: NavItem = { label: 'Cobranza', href: '/admin/cobranza', icon: Receipt }

export function navItemsPara(
  variante: VarianteShell,
  roleName: RoleName | null,
  rolPlataforma?: RolPlataforma | null,
): NavItem[] {
  if (variante !== 'plataforma') return visibleNavItems(roleName)
  if (rolPlataforma === SUPER_ADMIN) return [...ADMIN_NAV_ITEMS, ADMIN_NAV_COBRANZA, ADMIN_NAV_USUARIOS, ADMIN_NAV_CONFIGURACION]
  if (rolPlataforma === COBRANZA) return [ADMIN_NAV_COBRANZA]
  return ADMIN_NAV_ITEMS
}
