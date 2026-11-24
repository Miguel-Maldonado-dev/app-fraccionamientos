import Image from 'next/image'
import { LogOut } from 'lucide-react'
import { logout } from '@/features/auth/actions'
import { initialsOf } from '@/lib/initials'
import { ROL_LABEL, type RoleName, type RolPlataforma } from '@/lib/constants'
import type { VarianteShell } from './nav-items'
import { NavList } from './nav-list'

/** Datos del usuario que cruzan al cliente: solo valores serializables. */
export type ShellUser = {
  userName: string
  roleName: RoleName | null
  fraccionamientoNombre: string
  variante: VarianteShell
  /** Rol en la consola (super admin o soporte); ausente fuera de la consola. */
  rolPlataforma?: RolPlataforma | null
}

export const SUBTITULO_PLATAFORMA = 'Consola de plataforma'

export const subtituloShell = (user: ShellUser) =>
  user.variante === 'plataforma' ? SUBTITULO_PLATAFORMA : user.fraccionamientoNombre

export const rolShell = (user: ShellUser) =>
  user.variante === 'plataforma'
    ? ROL_LABEL[user.rolPlataforma ?? 'super_admin']
    : user.roleName
      ? ROL_LABEL[user.roleName]
      : null

/** Logotipo oficial con letras blancas (1200×210), para el fondo azul marino del menú. */
const LOGOTIPO_BLANCO = { src: '/brand/weadmi-logotipo-blanco-v2.png', w: 1200, h: 210 }
const ANCHO_LOGO = 176

/**
 * Menú lateral (escritorio y hoja móvil): fondo azul marino sólido de la marca, logotipo blanco
 * (el fraccionamiento ya está en la barra superior), navegación y perfil anclado abajo.
 */
export function SidebarContent({ user, onNavigate }: { user: ShellUser; onNavigate?: () => void }) {
  const rol = rolShell(user)
  return (
    <div className="flex h-full flex-col bg-[#071F49] text-white">
      <div className="px-6 pt-7 pb-7">
        <Image
          src={LOGOTIPO_BLANCO.src}
          alt="WEADMI"
          width={ANCHO_LOGO}
          height={Math.round((ANCHO_LOGO * LOGOTIPO_BLANCO.h) / LOGOTIPO_BLANCO.w)}
          className="shrink-0"
        />
      </div>
      <div className="flex-1 overflow-y-auto py-2">
        <NavList
          roleName={user.roleName}
          variante={user.variante}
          rolPlataforma={user.rolPlataforma ?? null}
          onNavigate={onNavigate}
        />
      </div>
      <div className="p-3">
        <div className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/[0.06] p-3">
          <span
            aria-hidden="true"
            title={user.userName}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-white text-base font-semibold text-[#071F49] select-none"
          >
            {initialsOf(user.userName)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user.userName}</p>
            {rol && <p className="truncate text-xs text-white/65">{rol}</p>}
          </div>
          <form action={logout} suppressHydrationWarning>
            <button
              type="submit"
              aria-label="Cerrar sesión"
              className="inline-flex size-9 items-center justify-center rounded-lg text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C7C7] motion-reduce:transition-none"
            >
              <LogOut className="size-5" strokeWidth={1.75} />
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
