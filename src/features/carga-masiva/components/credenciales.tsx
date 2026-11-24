'use client'

import { useState } from 'react'
import { FileSpreadsheet, FileText, KeyRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { descargar } from '@/lib/download'
import type { Credencial } from '../ejecucion'

export const AVISO_DESCARGA = 'Descarga el archivo ahora; las contraseñas no se pueden volver a consultar.'
export const MSG_ERROR_CREDENCIALES = 'No se pudo generar el archivo de credenciales. Intenta de nuevo.'

/** Descarga de las credenciales generadas por la importación de domicilios (Excel y PDF). */
export function Credenciales({
  credenciales,
  fraccionamiento,
  fecha,
}: {
  credenciales: readonly Credencial[]
  fraccionamiento: string
  fecha: string
}) {
  const [ocupado, setOcupado] = useState<'xlsx' | 'pdf' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function bajar(formato: 'xlsx' | 'pdf') {
    setOcupado(formato)
    setError(null)
    try {
      const [{ credencialesExcel, credencialesPdf }, { nombreArchivo }] = await Promise.all([
        import('../export/credenciales'),
        import('../export/datos'),
      ])
      const blob =
        formato === 'xlsx'
          ? await credencialesExcel(credenciales)
          : credencialesPdf(credenciales, { fraccionamiento, fecha }, await (await import('@/lib/logo-pdf')).cargarLogo())
      descargar(blob, nombreArchivo('credenciales', fraccionamiento, fecha, formato))
    } catch {
      setError(MSG_ERROR_CREDENCIALES)
    } finally {
      setOcupado(null)
    }
  }

  const conPassword = credenciales.filter((c) => c.password).length
  return (
    <div className="space-y-3 rounded-lg border border-warning-foreground/30 bg-warning-light p-4">
      <div className="flex items-start gap-3">
        <KeyRound className="mt-0.5 size-5 shrink-0 text-warning-foreground" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium text-foreground">
            {credenciales.length} credenciales ({conPassword} con contraseña temporal)
          </p>
          <p role="alert" className="text-sm text-warning-foreground">
            {AVISO_DESCARGA}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" loading={ocupado === 'xlsx'} disabled={ocupado != null} onClick={() => void bajar('xlsx')}>
          {ocupado === 'xlsx' ? null : <FileSpreadsheet />}
          Credenciales en Excel
        </Button>
        <Button type="button" variant="secondary" loading={ocupado === 'pdf'} disabled={ocupado != null} onClick={() => void bajar('pdf')}>
          {ocupado === 'pdf' ? null : <FileText />}
          Credenciales en PDF
        </Button>
        {error ? <p className="text-[13px] text-danger-foreground">{error}</p> : null}
      </div>
    </div>
  )
}
