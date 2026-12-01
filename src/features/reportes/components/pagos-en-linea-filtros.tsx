'use client'

import { Search } from 'lucide-react'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { FilterBar } from '@/components/filter-bar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { todayISO } from '@/lib/dates'

/** Filtro de fechas del reporte "Pagos en línea"; misma validación que "Pagos por usuario". */
export function PagosEnLineaFiltros({
  inicio: inicioProp = '',
  fin: finProp = '',
}: {
  inicio?: string
  fin?: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [inicio, setInicio] = useState(inicioProp)
  const [fin, setFin] = useState(finProp)
  const hoy = todayISO()

  function onFinChange(value: string) {
    if (!inicio) {
      toast.error('Primero debes seleccionar la fecha de inicio.')
      return
    }
    setFin(value)
  }

  function buscar() {
    if (!inicio || !fin) {
      toast.error('Debes seleccionar todos los filtros para poder generar el reporte.')
      return
    }
    const qs = new URLSearchParams({ tab: 'en-linea', inicio, fin })
    router.replace(`${pathname}?${qs.toString()}`)
  }

  return (
    <FilterBar
      onClear={() => {
        setInicio('')
        setFin('')
        router.replace(`${pathname}?tab=en-linea`)
      }}
    >
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="en-linea-inicio" className="text-xs font-medium text-muted-foreground">
          Fecha inicio
        </Label>
        <Input
          id="en-linea-inicio"
          type="date"
          max={hoy}
          value={inicio}
          onChange={(e) => setInicio(e.target.value)}
          className="w-44"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="en-linea-fin" className="text-xs font-medium text-muted-foreground">
          Fecha fin
        </Label>
        <Input
          id="en-linea-fin"
          type="date"
          min={inicio || undefined}
          max={hoy}
          value={fin}
          onChange={(e) => onFinChange(e.target.value)}
          className="w-44"
        />
      </div>
      <Button type="button" onClick={buscar}>
        <Search />
        Buscar
      </Button>
    </FilterBar>
  )
}
