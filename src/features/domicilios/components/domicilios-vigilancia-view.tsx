'use client'

import { useMemo, useState, useTransition } from 'react'
import { Eye } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/data-table'
import { SearchInput } from '@/components/search-input'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { ActionResult } from '@/lib/action-result'
import { matches } from '@/lib/search'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { MSG_SIN_TELEFONO } from '../messages'
import type { DomicilioVigilancia } from '../vigilancia'

type VerTelefono = (domicilioId: number) => Promise<ActionResult<{ telefono: string }>>

function CeldaTelefono({ row, verTelefono }: { row: DomicilioVigilancia; verTelefono: VerTelefono }) {
  const [telefono, setTelefono] = useState<string | null>(null)
  const [pendiente, startTransition] = useTransition()
  if (!row.tieneTelefono) return <span className="text-muted-foreground">{MSG_SIN_TELEFONO}</span>
  if (telefono) return <a href={`tel:${telefono}`} className="font-medium tabular-nums hover:underline">{telefono}</a>
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="tabular-nums">{row.telefonoMascara}</span>
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={pendiente}
        onClick={(e) => {
          e.stopPropagation()
          startTransition(async () => {
            const r = await verTelefono(row.domicilioId)
            if (r.ok) setTelefono(r.data.telefono)
            else toast.error(r.error)
          })
        }}
      >
        <Eye aria-hidden />
        Ver teléfono
      </Button>
    </span>
  )
}

/** Domicilios para vigilancia: sin detalle, sin datos financieros (spec 2026-11-30 §4.2). */
export function DomiciliosVigilanciaView({ rows, verTelefono }: { rows: DomicilioVigilancia[]; verTelefono: VerTelefono }) {
  const [query, setQuery] = useState('')
  const q = useDebouncedValue(query, 300)
  const filtradas = useMemo(() => rows.filter((r) => matches([r.direccion, r.residentePrincipal], q)), [rows, q])

  const columns: Column<DomicilioVigilancia>[] = [
    { key: 'direccion', header: 'Dirección', cell: (r) => <span className="font-medium">{r.direccion}</span>, sortValue: (r) => r.direccion, tarjeta: 'titulo' },
    { key: 'residente', header: 'Residente principal', cell: (r) => r.residentePrincipal ?? '—', sortValue: (r) => r.residentePrincipal ?? '' },
    { key: 'telefono', header: 'Teléfono', cell: (r) => <CeldaTelefono row={r} verTelefono={verTelefono} /> },
    {
      key: 'estado',
      header: 'Estado',
      cell: (r) => (
        <Badge variant={r.accesoActivo ? 'success' : 'danger'} dot>
          {r.accesoActivo ? 'Acceso activo' : 'Acceso restringido'}
        </Badge>
      ),
      sortValue: (r) => (r.accesoActivo ? 0 : 1),
    },
  ]

  return (
    <div className="space-y-4">
      <SearchInput id="dom-vig-q" value={query} onChange={setQuery} placeholder="Buscar por dirección o residente..." />
      <Card className="p-0">
        <DataTable
          columns={columns}
          rows={filtradas}
          getRowKey={(r) => r.domicilioId}
          entityLabel="domicilios"
          emptyTitle="Sin domicilios"
        />
      </Card>
    </div>
  )
}
