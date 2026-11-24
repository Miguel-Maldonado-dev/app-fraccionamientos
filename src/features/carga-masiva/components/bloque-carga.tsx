'use client'

import { useId, useRef, useState } from 'react'
import { Download, FileDown, FileSpreadsheet, FileText, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { ActionResult } from '@/lib/action-result'
import { todayISO } from '@/lib/dates'
import { descargar } from '@/lib/download'
import { TAMANO_BLOQUE, type Credencial, type ResultadoFila, type ResumenPrevia } from '../ejecucion'
import { csv, csvErrores, datosClave, nombreArchivo } from '../export/datos'
import { ENCABEZADOS, type FilaPrevia, type TipoCarga } from '../tipos'
import { Credenciales } from './credenciales'
import { VistaPrevia, type FilaVista } from './vista-previa'

export type AccionesCarga = {
  previsualizar: (
    tipo: TipoCarga,
    form: FormData,
  ) => Promise<ActionResult<{ filas: FilaPrevia[]; resumen: ResumenPrevia; crudas: Record<string, string>[] }>>
  ejecutar: (tipo: TipoCarga, crudas: Record<string, string>[]) => Promise<ActionResult<{ resultados: ResultadoFila[] }>>
  exportar: (tipo: TipoCarga) => Promise<ActionResult<{ filas: Record<string, string>[] }>>
}

export const MSG_ERROR_IMPORTAR =
  'La importación se detuvo. Si ya se crearon cuentas en ese bloque, sus contraseñas no se pudieron recuperar: restablécelas desde el detalle del domicilio. Vuelve a cargar el archivo para continuar; lo ya creado se omitirá.'
export const MSG_ERROR_EXPORTAR = 'No se pudo exportar. Intenta de nuevo.'
export const MSG_ERROR_LEER = 'No se pudo leer el archivo. Intenta de nuevo.'

const NUM = new Intl.NumberFormat('en-US')

type Previa = {
  nombre: string
  filas: FilaPrevia[]
  resumen: ResumenPrevia
  crudas: Record<string, string>[]
}
type Importacion = { resultados: Map<number, ResultadoFila>; hecho: number; total: number; terminado: boolean }

/** Carga de un tipo de archivo: plantilla, vista previa, importación por bloques y exportación. */
export function BloqueCarga({
  tipo,
  titulo,
  descripcion,
  fraccionamiento,
  acciones,
}: {
  tipo: TipoCarga
  titulo: string
  descripcion: string
  fraccionamiento: string
  acciones: AccionesCarga
}) {
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [previa, setPrevia] = useState<Previa | null>(null)
  const [importacion, setImportacion] = useState<Importacion | null>(null)
  const [exportando, setExportando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function bajarPlantilla() {
    setError(null)
    try {
      const { plantilla } = await import('../plantillas')
      const datos = await plantilla(tipo)
      descargar(new Blob([datos]), `plantilla-${tipo}.xlsx`)
    } catch {
      setError(MSG_ERROR_EXPORTAR)
    }
  }

  async function elegirArchivo(archivo: File | undefined) {
    if (!archivo) return
    setError(null)
    setPrevia(null)
    setImportacion(null)
    setLeyendo(true)
    try {
      const form = new FormData()
      form.set('archivo', archivo)
      const r = await acciones.previsualizar(tipo, form)
      if (!r.ok) return setError(r.error)
      setPrevia({ nombre: archivo.name, ...r.data })
    } catch {
      setError(MSG_ERROR_LEER)
    } finally {
      setLeyendo(false)
      if (input.current) input.current.value = ''
    }
  }

  async function confirmar() {
    if (!previa) return
    const porCrear = previa.filas.filter((f) => f.estado === 'crear')
    const resultados = new Map<number, ResultadoFila>()
    setError(null)
    setImportacion({ resultados, hecho: 0, total: porCrear.length, terminado: false })
    const cruda = new Map(previa.crudas.map((c, i) => [previa.filas[i].fila, c]))
    let hecho = 0
    try {
      // Secuencial a propósito: cada bloque usa un snapshot nuevo y las cuentas creadas en bloques anteriores.
      for (let i = 0; i < porCrear.length; i += TAMANO_BLOQUE) {
        const bloque = porCrear.slice(i, i + TAMANO_BLOQUE)
        const r = await acciones.ejecutar(
          tipo,
          bloque.map((f) => cruda.get(f.fila)!),
        )
        if (!r.ok) throw new Error(r.error)
        for (const res of r.data.resultados) resultados.set(res.fila, res)
        hecho += bloque.length
        setImportacion({ resultados: new Map(resultados), hecho, total: porCrear.length, terminado: false })
      }
    } catch (e) {
      setError(e instanceof Error && e.message ? `${e.message} ${MSG_ERROR_IMPORTAR}` : MSG_ERROR_IMPORTAR)
    }
    setImportacion({ resultados: new Map(resultados), hecho, total: porCrear.length, terminado: true })
  }

  async function exportar(formato: 'xlsx' | 'csv') {
    setError(null)
    setExportando(true)
    try {
      const r = await acciones.exportar(tipo)
      if (!r.ok) return setError(r.error)
      const encabezados = ENCABEZADOS[tipo]
      const filas = r.data.filas.map((f) => encabezados.map((h) => f[h] ?? ''))
      const nombre = nombreArchivo(`carga-${tipo}`, fraccionamiento, todayISO(), formato)
      if (formato === 'csv') {
        descargar(new Blob([csv(encabezados, filas)], { type: 'text/csv;charset=utf-8' }), nombre)
      } else {
        const { libroExcel } = await import('../export/credenciales')
        descargar(await libroExcel(tipo, encabezados, filas), nombre)
      }
    } catch {
      setError(MSG_ERROR_EXPORTAR)
    } finally {
      setExportando(false)
    }
  }

  function bajarErrores() {
    if (!previa) return
    const nombre = nombreArchivo(`errores-${tipo}`, fraccionamiento, todayISO(), 'csv')
    // Tras importar, también van las filas con error de ejecución y las que quedaron sin importar.
    const filas: FilaPrevia[] = previa.filas.map((f, i) => {
      const v = filasVista[i]
      if (v.estado === 'pendiente') return { ...f, estado: 'error', motivo: 'Sin importar' }
      if (v.estado === 'error' && f.estado === 'crear') return { ...f, estado: 'error', motivo: v.motivo }
      return f
    })
    descargar(new Blob([csvErrores(tipo, filas)], { type: 'text/csv;charset=utf-8' }), nombre)
  }

  const importando = importacion != null && !importacion.terminado
  const filasVista: FilaVista[] = previa
    ? previa.filas.map((f) => {
        const datos = datosClave(tipo, f)
        if (!importacion?.terminado || f.estado !== 'crear') return { ...f, datos }
        const r = importacion.resultados.get(f.fila)
        if (!r) return { fila: f.fila, estado: 'pendiente', advertencias: f.advertencias, datos }
        return { fila: r.fila, estado: r.estado, motivo: r.motivo, advertencias: r.advertencias, datos }
      })
    : []
  const credenciales: Credencial[] = importacion?.terminado
    ? [...importacion.resultados.values()].flatMap((r) => (r.credencial ? [r.credencial] : []))
    : []
  const final = importacion?.terminado ? contar(filasVista) : null

  return (
    <section aria-labelledby={`${inputId}-t`} className="space-y-4 rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 id={`${inputId}-t`} className="font-heading text-lg font-semibold text-brand-navy">
            {titulo}
          </h3>
          <p className="text-sm text-secondary-foreground">{descripcion}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" onClick={() => void bajarPlantilla()}>
            <FileDown />
            Descargar plantilla
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="secondary" loading={exportando} disabled={exportando}>
                {exportando ? null : <Download />}
                Exportar
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-44">
              <DropdownMenuItem onSelect={() => void exportar('xlsx')}>
                <FileSpreadsheet aria-hidden="true" />
                Excel (.xlsx)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void exportar('csv')}>
                <FileText aria-hidden="true" />
                CSV
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={input}
          id={inputId}
          type="file"
          accept=".xlsx,.csv"
          className="sr-only"
          disabled={leyendo || importando}
          onChange={(e) => void elegirArchivo(e.target.files?.[0])}
        />
        <Button type="button" loading={leyendo} disabled={leyendo || importando} onClick={() => input.current?.click()}>
          {leyendo ? null : <Upload />}
          {leyendo ? 'Revisando archivo…' : 'Elegir archivo (.xlsx o .csv)'}
        </Button>
        {previa ? <span className="text-sm text-muted-foreground">{previa.nombre}</span> : null}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-danger-foreground">
          {error}
        </p>
      ) : null}

      {previa ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium tabular-nums text-foreground" data-testid="resumen">
              {final
                ? `${NUM.format(final.creado)} creadas · ${NUM.format(final.omitido)} omitidas · ${NUM.format(final.error)} con error`
                : `${NUM.format(previa.resumen.crear)} a crear · ${NUM.format(previa.resumen.omitir)} omitidas · ${NUM.format(previa.resumen.error)} con error`}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {previa.resumen.error > 0 || (final?.error ?? 0) > 0 ? (
                <Button type="button" variant="ghost" onClick={bajarErrores}>
                  <Download />
                  Descargar errores
                </Button>
              ) : null}
              {importacion?.terminado ? null : (
                <Button
                  type="button"
                  loading={importando}
                  disabled={importando || previa.resumen.crear === 0}
                  onClick={() => void confirmar()}
                >
                  Confirmar importación
                </Button>
              )}
            </div>
          </div>
          <p role="status" aria-live="polite" className="text-[13px] tabular-nums text-muted-foreground">
            {importando ? `Importando… ${NUM.format(importacion.hecho)} de ${NUM.format(importacion.total)}` : null}
          </p>
          {credenciales.length > 0 ? (
            <Credenciales credenciales={credenciales} fraccionamiento={fraccionamiento} fecha={todayISO()} />
          ) : null}
          <VistaPrevia filas={filasVista} />
        </div>
      ) : null}
    </section>
  )
}

/** Resumen final: las filas omitidas o con error en la vista previa también cuentan. */
function contar(filas: FilaVista[]) {
  const c = { creado: 0, omitido: 0, error: 0 }
  for (const f of filas) {
    if (f.estado === 'creado') c.creado++
    else if (f.estado === 'omitido' || f.estado === 'omitir') c.omitido++
    else if (f.estado === 'error' || f.estado === 'pendiente') c.error++
  }
  return c
}
