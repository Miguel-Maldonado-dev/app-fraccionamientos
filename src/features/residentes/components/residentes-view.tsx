'use client'

import { useMemo } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { FilterBar } from '@/components/filter-bar'
import { Paginador } from '@/components/paginador'
import { SearchInput } from '@/components/search-input'
import { SearchableSelect } from '@/components/searchable-select'
import { Card } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import type { Pagina } from '@/lib/supabase/paginar'
import { useBusquedaUrl, useParametrosUrl } from '@/lib/use-parametros-url'
import type { DispositivoLigado, ResidenteConDomicilio } from '../queries'
import { ResidentesTable } from './residentes-table'

/** Residentes con búsqueda (`?q=`) y domicilio (`?domicilio=`) en la URL; la página viene filtrada del servidor. */
export function ResidentesView({
  pagina,
  domicilios,
  domicilioId,
  accesoApp = false,
  dispositivos,
  puedeDesligar = false,
}: {
  pagina: Pagina<ResidenteConDomicilio>
  domicilios: { id: number; direccion: string }[]
  domicilioId?: number
  /** Columna App y acciones de la cuenta (administrador y tesorero). */
  accesoApp?: boolean
  dispositivos?: DispositivoLigado[]
  /** Solo el administrador desliga dispositivos. */
  puedeDesligar?: boolean
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { actualizar, valor } = useParametrosUrl()
  const { texto, setTexto } = useBusquedaUrl()
  const options = useMemo(
    () => domicilios.map((o) => ({ value: String(o.id), label: o.direccion })),
    [domicilios],
  )
  const conFiltros = Boolean(valor('q')) || domicilioId !== undefined

  return (
    <div className="space-y-6">
      <FilterBar
        onClear={() => {
          setTexto('')
          router.replace(pathname)
        }}
      >
        <SearchInput
          id="res-q"
          value={texto}
          onChange={setTexto}
          placeholder="Buscar por nombre, teléfono o domicilio..."
        />
        {/* Celular: a todo el ancho (los domicilios pueden tener nombres largos). */}
        <div className="col-span-2 flex min-w-0 flex-col gap-1 sm:min-w-[240px] sm:gap-1.5">
          <Label id="res-dom-label" htmlFor="res-dom" className="text-[11px] font-medium text-muted-foreground sm:text-xs">
            Domicilio
          </Label>
          <SearchableSelect
            id="res-dom"
            aria-labelledby="res-dom-label"
            options={options}
            value={domicilioId === undefined ? null : String(domicilioId)}
            onChange={(v) => actualizar({ domicilio: v })}
            placeholder="Seleccionar domicilio..."
            allowClear
          />
        </div>
      </FilterBar>
      <Card className="p-0">
        <ResidentesTable
          rows={pagina.filas}
          accesoApp={accesoApp}
          dispositivos={dispositivos}
          puedeDesligar={puedeDesligar}
          paginacionLocal={false}
          emptyDescription={conFiltros ? 'No hay residentes con los filtros seleccionados.' : undefined}
        />
        <div className="px-4">
          <Paginador pagina={pagina.pagina} paginas={pagina.paginas} total={pagina.total} />
        </div>
      </Card>
    </div>
  )
}
