'use client'

import { useRouter } from 'next/navigation'
import { cn } from '@/lib/utils'
import { useEffect, useRef, useState, useTransition } from 'react'
import { CheckCircle2, DoorOpen } from 'lucide-react'
import { FormDialog } from '@/components/form-dialog'
import { SearchableSelect } from '@/components/searchable-select'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import type { ActionResult } from '@/lib/action-result'
import type { SalidaVigilancia } from '@/features/fraccionamientos/vigilancia-salidas'
import { MOTIVOS_APERTURA, MSG_NO_ABRIO, MSG_SIN_SALIDAS, NOTA_MAX, validarApertura } from '../motivos'

type Abrir = (
  salidaId: string,
  motivo: string,
  domicilioId?: number | null,
  nota?: string | null,
) => Promise<ActionResult<{ status: 'opened' | 'denied' | 'failed' | 'timeout' }>>

/** `esServicio`: cuenta de servicio (basura, gas, personal); se muestra con la etiqueta "Servicio". */
export type DomicilioOpcion = { id: number; direccion: string; residente: string | null; esServicio?: boolean }

/** Columnas en pantallas grandes: 4 por fila como máximo; con menos salidas se reparten el ancho. */
const COLUMNAS_LG: Record<number, string> = {
  0: 'lg:grid-cols-1',
  1: 'lg:grid-cols-1',
  2: 'lg:grid-cols-2',
  3: 'lg:grid-cols-3',
  4: 'lg:grid-cols-4',
}

type Fase = { tipo: 'normal' } | { tipo: 'abierto' } | { tipo: 'error'; mensaje: string }

const DURACION_RESULTADO = 2500

/** Pantalla Aperturas de vigilancia: botones WEADMI con las salidas habilitadas en la consola. */
export function AperturasCaseta({
  salidas,
  domicilios,
  abrir,
  buscarDomicilios,
}: {
  salidas: SalidaVigilancia[]
  /** Primeros domicilios (máx. 50); con `buscarDomicilios` el resto se busca en el servidor. */
  domicilios: DomicilioOpcion[]
  abrir: Abrir
  buscarDomicilios?: (texto: string) => Promise<ActionResult<DomicilioOpcion[]>>
}) {
  const [encontrados, setEncontrados] = useState<DomicilioOpcion[] | null>(null)
  const [elegido, setElegido] = useState<DomicilioOpcion | null>(null)
  const ultimaBusqueda = useRef(0)
  const retraso = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(retraso.current), [])
  const buscar = buscarDomicilios
    ? (texto: string) => {
        clearTimeout(retraso.current)
        retraso.current = setTimeout(async () => {
          const n = ++ultimaBusqueda.current
          const r = await buscarDomicilios(texto.trim())
          if (n !== ultimaBusqueda.current) return
          if (r.ok) setEncontrados(r.data)
        }, 300)
      }
    : undefined
  const router = useRouter()
  const [activo, setActivo] = useState<SalidaVigilancia | null>(null)
  const [motivo, setMotivo] = useState<string>('')
  const [domicilio, setDomicilio] = useState<string | null>(null)
  const [nota, setNota] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [fases, setFases] = useState<Record<string, Fase>>({})
  const [pendiente, startTransition] = useTransition()
  const temporizadores = useRef<Record<string, ReturnType<typeof setTimeout>>>({})
  useEffect(() => () => Object.values(temporizadores.current).forEach(clearTimeout), [])

  const mostrar = (id: string, f: Fase) => {
    setFases((p) => ({ ...p, [id]: f }))
    clearTimeout(temporizadores.current[id])
    temporizadores.current[id] = setTimeout(() => setFases((p) => ({ ...p, [id]: { tipo: 'normal' } })), DURACION_RESULTADO)
  }

  const abrirDialogo = (s: SalidaVigilancia) => {
    setActivo(s)
    setMotivo('')
    setDomicilio(null)
    setElegido(null)
    setEncontrados(null)
    setNota('')
    setError(null)
  }

  const enviar = () => {
    if (!activo) return
    const domId = domicilio ? Number(domicilio) : null
    const v = validarApertura(motivo, domId, nota)
    if (!v.ok) {
      setError(v.error)
      return
    }
    const salida = activo
    startTransition(async () => {
      const r = await abrir(salida.salidaId, v.datos.motivo, v.datos.domicilioId, v.datos.nota)
      // Se registró una apertura (exitosa o no): recarga para que aparezca en "Aperturas de hoy".
      router.refresh()
      setActivo(null)
      if (r.ok) mostrar(salida.salidaId, r.data.status === 'opened' ? { tipo: 'abierto' } : { tipo: 'error', mensaje: MSG_NO_ABRIO })
      else mostrar(salida.salidaId, { tipo: 'error', mensaje: r.error })
    })
  }

  if (salidas.length === 0) {
    return (
      <p role="alert" className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        {MSG_SIN_SALIDAS}
      </p>
    )
  }

  // Conserva la opción elegida aunque la búsqueda actual ya no la incluya.
  const lista = encontrados ?? domicilios
  const visibles = elegido && !lista.some((d) => d.id === elegido.id) ? [elegido, ...lista] : lista
  const opciones = visibles.map((d) => ({
    value: String(d.id),
    label: d.residente ? `${d.direccion} · ${d.residente}` : d.direccion,
    badge: d.esServicio ? 'Servicio' : undefined,
  }))

  return (
    <>
      <div className={cn('grid grid-cols-1 gap-3 sm:grid-cols-2', COLUMNAS_LG[Math.min(salidas.length, 4)])}>
        {salidas.map((s) => {
          const fase = fases[s.salidaId] ?? { tipo: 'normal' }
          return (
            <Button
              key={s.salidaId}
              type="button"
              aria-label={s.nombre}
              variant="default"
              // Resultado con los mismos colores que la app: degradado verde (abierto) o rojo (error), texto blanco.
              className={cn(
                // Alto fijo: el resultado reemplaza al nombre en el mismo espacio, sin que el botón crezca.
                'h-28 flex-col gap-2 overflow-hidden px-4 py-3 text-base whitespace-normal',
                fase.tipo === 'abierto' && 'bg-linear-to-br from-[#15A34A] to-[#22C55E] text-white hover:from-[#15A34A] hover:to-[#22C55E]',
                fase.tipo === 'error' && 'bg-linear-to-br from-[#DC2626] to-[#EF4444] text-white hover:from-[#DC2626] hover:to-[#EF4444]',
              )}
              onClick={() => abrirDialogo(s)}
            >
              {fase.tipo === 'abierto' ? (
                <CheckCircle2 className="size-8" aria-hidden />
              ) : (
                <DoorOpen className="size-8" aria-hidden />
              )}
              {fase.tipo === 'normal' ? (
                <span className="line-clamp-2 break-words">{s.nombre}</span>
              ) : (
                <span role="status" className="line-clamp-2 break-words">
                  {fase.tipo === 'abierto' ? 'Abierto' : fase.mensaje}
                </span>
              )}
            </Button>
          )
        })}
      </div>
      <FormDialog
        title={activo ? `Abrir ${activo.nombre}` : 'Abrir'}
        description="Indica el motivo de la apertura."
        open={activo !== null}
        onOpenChange={(o) => {
          if (!o && !pendiente) setActivo(null)
        }}
        size="sm"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setActivo(null)} disabled={pendiente}>
              Cancelar
            </Button>
            <Button type="button" onClick={enviar} disabled={pendiente}>
              {pendiente ? 'Abriendo…' : 'Abrir'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="apertura-motivo">Motivo</Label>
            <Select value={motivo} onValueChange={(m) => { setMotivo(m); setError(null) }}>
              <SelectTrigger id="apertura-motivo" className="w-full">
                <SelectValue placeholder="Elige un motivo" />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(MOTIVOS_APERTURA).map(([k, etiqueta]) => (
                  <SelectItem key={k} value={k}>
                    {etiqueta}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label id="apertura-domicilio-label">
              Domicilio{motivo === 'visita' ? '' : ' (opcional)'}
            </Label>
            <SearchableSelect
              aria-labelledby="apertura-domicilio-label"
              options={opciones}
              value={domicilio}
              onChange={(d) => {
                setDomicilio(d)
                setElegido(d ? (visibles.find((o) => String(o.id) === d) ?? null) : null)
                setError(null)
              }}
              onSearch={buscar}
              placeholder="Buscar domicilio..."
              allowClear
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="apertura-nota">Nota{motivo === 'otro' ? '' : ' (opcional)'}</Label>
            <Textarea
              id="apertura-nota"
              value={nota}
              maxLength={NOTA_MAX}
              onChange={(ev) => { setNota(ev.target.value); setError(null) }}
              rows={2}
            />
            <p className="text-right text-xs text-muted-foreground">{nota.length}/{NOTA_MAX}</p>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </FormDialog>
    </>
  )
}
