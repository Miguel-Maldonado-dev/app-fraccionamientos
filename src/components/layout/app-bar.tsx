import { BrandLogo } from '@/components/brand-logo'
import { MobileNav } from './mobile-nav'
import { subtituloShell, type ShellUser } from './sidebar-content'
import { UserMenu } from './user-menu'

export function AppBar({ user }: { user: ShellUser }) {
  return (
    <header className="sticky top-0 z-40 flex transform-gpu h-16 items-center gap-3 border-b border-border bg-card px-4 md:px-6 lg:px-8">
      <MobileNav user={user} />
      <p className="hidden truncate font-heading text-base font-semibold text-brand-navy sm:block">{subtituloShell(user)}</p>
      <div className="sm:hidden">
        <BrandLogo variant="isotipo" width={32} />
      </div>
      <div className="ml-auto">
        <UserMenu user={user} />
      </div>
    </header>
  )
}
