'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { RoleName, RolPlataforma } from '@/lib/constants'
import { cn } from '@/lib/utils'
import { navItemsPara, type VarianteShell } from './nav-items'

function isActive(pathname: string, href: string) {
  // Los inicios ('/' y '/admin') solo están activos en coincidencia exacta.
  return href === '/' || href === '/admin' ? pathname === href : pathname.startsWith(href)
}

export function NavList({
  roleName,
  variante,
  rolPlataforma = null,
  onNavigate,
}: {
  roleName: RoleName | null
  variante: VarianteShell
  rolPlataforma?: RolPlataforma | null
  onNavigate?: () => void
}) {
  const pathname = usePathname()
  const items = navItemsPara(variante, roleName, rolPlataforma)
  return (
    <nav className="flex flex-col gap-1.5 px-3">
      {items.map(({ label, href, icon: Icon }) => {
        const active = isActive(pathname, href)
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex h-12 items-center gap-3 rounded-lg px-3.5 text-[14.5px] font-medium whitespace-nowrap text-white transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00C7C7] focus-visible:ring-offset-2 focus-visible:ring-offset-[#071F49] [&_svg]:text-white',
              active
                ? 'nav-activo bg-gradient-to-r from-[#087BE8] to-[#00C7C7]'
                : 'text-white/90 hover:bg-white/[0.08] hover:text-white',
            )}
          >
            <Icon className="size-5" strokeWidth={1.75} />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}
