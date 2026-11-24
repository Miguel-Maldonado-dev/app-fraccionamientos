'use client'

import { FilterX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export function FilterBar({
  children,
  onClear,
  clearLabel = 'Limpiar filtros',
  actions,
}: {
  children: React.ReactNode
  onClear?: () => void
  clearLabel?: string
  /** Acciones sobre los resultados filtrados (p. ej. exportar), al final de la barra. */
  actions?: React.ReactNode
}) {
  return (
    // Celular: rejilla de dos columnas que ocupa todo el ancho (la búsqueda abarca las dos).
    <Card className="grid grid-cols-2 items-end gap-x-3 gap-y-2.5 p-3 sm:flex sm:flex-row sm:flex-wrap sm:gap-3 sm:p-4">
      {children}
      {onClear && (
        <Button type="button" variant="secondary" size="sm" onClick={onClear} className="max-sm:h-10 md:ml-auto">
          <FilterX /> {clearLabel}
        </Button>
      )}
      {actions}
    </Card>
  )
}
