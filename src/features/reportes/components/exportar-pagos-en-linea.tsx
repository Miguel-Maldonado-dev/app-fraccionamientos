'use client'

import { useState } from 'react'
import { Download, FileSpreadsheet, FileText } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { todayISO } from '@/lib/dates'
import { descargar } from '@/lib/download'
import { cargarLogo } from '@/lib/logo-pdf'
import type { Views } from '@/lib/supabase/types'
import { filasExportEnLinea } from '../export/filas-en-linea'
import { totalesEnLinea } from '../totals'

type Formato = 'xlsx' | 'pdf'

const MIME: Record<Formato, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
}

/** Exporta el reporte de pagos en línea. Las librerías de Excel y PDF se cargan solo al exportar. */
export function ExportarPagosEnLinea({
  rows,
  fraccionamiento,
  inicio,
  fin,
}: {
  rows: Views<'reporte_pagos_en_linea'>[]
  fraccionamiento: string
  inicio: string
  fin: string
}) {
  const [generando, setGenerando] = useState(false)

  async function exportar(formato: Formato) {
    setGenerando(true)
    try {
      const { crearExcelPagosEnLinea, crearPdfPagosEnLinea } = await import('../export/generar')
      const filas = filasExportEnLinea(rows)
      const meta = { fraccionamiento, inicio, fin, generado: todayISO(), ...totalesEnLinea(rows) }
      const contenido =
        formato === 'xlsx'
          ? await crearExcelPagosEnLinea(filas, meta)
          : crearPdfPagosEnLinea(filas, meta, await cargarLogo())
      descargar(new Blob([contenido], { type: MIME[formato] }), `pagos-en-linea-${inicio}_${fin}.${formato}`)
    } catch {
      toast.error('No se pudo generar el archivo. Inténtalo de nuevo.')
    } finally {
      setGenerando(false)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="secondary" disabled={rows.length === 0} loading={generando}>
          {generando ? null : <Download />}
          Exportar
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={() => exportar('xlsx')}>
          <FileSpreadsheet aria-hidden="true" />
          Excel (.xlsx)
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => exportar('pdf')}>
          <FileText aria-hidden="true" />
          PDF
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
