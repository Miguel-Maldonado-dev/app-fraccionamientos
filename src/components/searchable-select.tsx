'use client'

import { useState } from 'react'
import { ChevronsUpDown, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  disabled,
  allowClear,
  id,
  'aria-labelledby': ariaLabelledby,
  onSearch,
}: {
  /** `badge`: etiqueta opcional junto al texto (p. ej. "Servicio"); no participa en la búsqueda. */
  options: { value: string; label: string; badge?: string }[]
  value: string | null
  onChange: (v: string | null) => void
  placeholder: string
  disabled?: boolean
  allowClear?: boolean
  id?: string
  'aria-labelledby'?: string
  /** Búsqueda en el servidor: el texto se entrega aquí y `options` ya llega filtrado. */
  onSearch?: (texto: string) => void
}) {
  const [open, setOpen] = useState(false)
  const [busqueda, setBusqueda] = useState('')
  const selected = options.find((o) => o.value === value)

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            aria-labelledby={ariaLabelledby}
            variant="secondary"
            role="combobox"
            aria-expanded={open}
            disabled={disabled}
            className="h-10 w-full flex-1 justify-between font-normal"
          >
            <span className="flex min-w-0 items-center gap-1.5">
              <span className={selected ? 'truncate' : 'truncate text-muted-foreground'}>
                {selected?.label ?? placeholder}
              </span>
              {selected?.badge ? <Badge variant="primary">{selected.badge}</Badge> : null}
            </span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) rounded-lg p-0 shadow-elevated" align="start">
          <Command
            shouldFilter={!onSearch}
            filter={(itemValue, search) =>
              itemValue.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
            }
          >
            {onSearch ? (
              <CommandInput
                placeholder="Buscar..."
                value={busqueda}
                onValueChange={(t) => {
                  setBusqueda(t)
                  onSearch(t)
                }}
              />
            ) : (
              <CommandInput placeholder="Buscar..." />
            )}
            <CommandList>
              <CommandEmpty>Sin resultados</CommandEmpty>
              {options.map((o) => (
                <CommandItem
                  key={o.value}
                  value={o.label}
                  onSelect={() => {
                    onChange(o.value)
                    setOpen(false)
                  }}
                >
                  {o.label}
                  {o.badge ? <Badge variant="primary">{o.badge}</Badge> : null}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {allowClear && selected && !disabled && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Limpiar"
          onClick={() => onChange(null)}
        >
          <X />
        </Button>
      )}
    </div>
  )
}
