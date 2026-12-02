'use client'

import { Users } from 'lucide-react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { FilterBar } from '@/components/filter-bar'
import { LabeledSelect } from '@/components/labeled-select'
import { SearchInput } from '@/components/search-input'
import { Card } from '@/components/ui/card'
import { Paginador } from '@/components/paginador'
import type { Pagina } from '@/lib/supabase/paginar'
import type { Views } from '@/lib/supabase/types'
import { useBusquedaUrl } from '@/lib/use-parametros-url'
import { UsuariosTable, type OpcionesUsuarios } from './usuarios-table'

const ESTADO_OPTIONS = [
  { value: 'activos', label: 'Activos' },
  { value: 'inactivos', label: 'Inactivos' },
]

export function UsuariosView({
  pagina,
  currentUserId,
  estado,
  cambiarEstado,
  actualizar,
  restablecerPassword,
}: {
  /** Página ya filtrada en el servidor (estado y `?q=`). */
  pagina: Pagina<Views<'users_info'>>
  currentUserId: string
  estado: 'activos' | 'inactivos'
} & OpcionesUsuarios) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  // Conserva los demás parámetros (p. ej. `tab` en la consola); el cambio de estado regresa a la página 1.
  const irA = (estadoNuevo: string | null, sinBusqueda = false) => {
    const params = new URLSearchParams(searchParams.toString())
    if (estadoNuevo === null) params.delete('estado')
    else params.set('estado', estadoNuevo)
    if (sinBusqueda) params.delete('q')
    params.delete('pagina')
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname)
  }
  const { texto, setTexto } = useBusquedaUrl()

  return (
    <div className="space-y-6">
      <FilterBar
        onClear={() => {
          setTexto('')
          irA(null, true)
        }}
      >
        <SearchInput id="usr-q" value={texto} onChange={setTexto} placeholder="Buscar por nombre o email..." />
        <LabeledSelect
          id="usr-estado"
          label="Estado"
          icon={Users}
          options={ESTADO_OPTIONS}
          value={estado}
          onChange={(v) => irA(v ?? 'activos')}
        />
      </FilterBar>
      <Card className="p-0">
        <UsuariosTable
          rows={pagina.filas}
          currentUserId={currentUserId}
          cambiarEstado={cambiarEstado}
          actualizar={actualizar}
          restablecerPassword={restablecerPassword}
        />
        <div className="px-4">
          <Paginador pagina={pagina.pagina} paginas={pagina.paginas} total={pagina.total} />
        </div>
      </Card>
    </div>
  )
}
