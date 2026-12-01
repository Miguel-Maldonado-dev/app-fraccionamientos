'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ActionResult } from '@/lib/action-result'
import type { SalidaOpcion } from '../access-core'
import { NOMBRE_SALIDA_MAX, type SalidaVigilancia } from '../vigilancia-salidas'

export type EstadoVigilanciaUi = 'sin-configurar' | 'listo' | 'error' | 'titular-perdido'

const ETIQUETA: Record<EstadoVigilanciaUi, string> = {
  'sin-configurar': 'Sin configurar',
  listo: 'Listo',
  error: 'Error de sincronización',
  'titular-perdido': 'El titular ya no existe en access-core',
}

const VARIANTE = { 'sin-configurar': 'neutral', listo: 'success', error: 'danger', 'titular-perdido': 'danger' } as const

/** Consola: titular "Vigilancia WEADMI" y el permiso con el que abre desde caseta. */
export function VigilanciaConfig({
  titularId,
  perfilId,
  estado,
  perfiles,
  crear,
  guardar,
}: {
  titularId: string | null
  perfilId: string | null
  estado: EstadoVigilanciaUi
  perfiles: { id: string; nombre: string }[] | null
  crear: () => Promise<ActionResult<{ id: string }>>
  guardar: (perfilId: string) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [perfil, setPerfil] = useState(perfilId ?? '')
  const [ocupado, setOcupado] = useState<'crear' | 'guardar' | null>(null)

  async function correr(tipo: 'crear' | 'guardar', fn: () => Promise<ActionResult<unknown>>, exito: string) {
    setOcupado(tipo)
    try {
      const r = await fn()
      if (r.ok) {
        toast.success(exito)
        router.refresh()
      } else toast.error(r.error)
    } finally {
      setOcupado(null)
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm">
        Estado: <Badge variant={VARIANTE[estado]}>{ETIQUETA[estado]}</Badge>
      </p>
      {titularId && estado !== 'titular-perdido' ? (
        <p className="text-sm text-secondary-foreground">Titular: Vigilancia WEADMI</p>
      ) : (
        // Sin titular, o el guardado ya no existe en access-core: la acción detecta el 404 y crea otro.
        <Button type="button" onClick={() => correr('crear', crear, 'Titular de vigilancia creado')} loading={ocupado === 'crear'}>
          {titularId ? 'Volver a crear titular de vigilancia' : 'Crear titular de vigilancia'}
        </Button>
      )}
      {perfiles === null ? (
        <p className="text-sm text-secondary-foreground">No se pudo consultar access-core.</p>
      ) : (
        <div className="space-y-1.5">
          <Label htmlFor="perfil-vigilancia">Permiso de vigilancia</Label>
          <div className="flex flex-wrap gap-2">
            <Select value={perfil} disabled={!titularId} onValueChange={(v) => setPerfil(v ?? '')}>
              <SelectTrigger id="perfil-vigilancia" className="w-64" aria-label="Permiso de vigilancia">
                <SelectValue placeholder="Elige un permiso" />
              </SelectTrigger>
              <SelectContent>
                {perfiles.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.nombre}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="secondary"
              disabled={!titularId || !perfil}
              loading={ocupado === 'guardar'}
              onClick={() => correr('guardar', () => guardar(perfil), 'Permiso de vigilancia guardado')}
            >
              Guardar
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

const aliasDe = (s: SalidaOpcion) => s.alias || `Salida ${s.salida + 1}`

type Fila = { habilitada: boolean; nombre: string }

/**
 * Consola: salidas de la instalación que vigilancia abre desde caseta (independientes de los botones de la
 * app). Cada salida se habilita con una casilla y lleva el nombre que verá el guardia.
 */
export function SalidasVigilanciaConfig({
  salidas,
  habilitadas,
  guardar,
}: {
  salidas: SalidaOpcion[] | null
  habilitadas: SalidaVigilancia[]
  guardar: (items: SalidaVigilancia[]) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [filas, setFilas] = useState<Record<string, Fila>>(() => {
    const previas = new Map(habilitadas.map((h) => [h.salidaId, h.nombre]))
    return Object.fromEntries(
      (salidas ?? []).map((s) => [s.id, { habilitada: previas.has(s.id), nombre: previas.get(s.id) ?? aliasDe(s) }]),
    )
  })
  const [guardando, setGuardando] = useState(false)

  if (salidas === null) return <p className="text-sm text-secondary-foreground">No se pudo consultar access-core.</p>
  if (salidas.length === 0) return <p className="text-sm text-secondary-foreground">La instalación no tiene salidas.</p>

  // Orden: primero las ya habilitadas en su orden guardado, luego las demás como las da access-core.
  const posicion = new Map(habilitadas.map((h, i) => [h.salidaId, i]))
  const ordenadas = [...salidas].sort(
    (a, b) => (posicion.get(a.id) ?? Infinity) - (posicion.get(b.id) ?? Infinity),
  )

  const cambiar = (id: string, cambio: Partial<Fila>) => setFilas((p) => ({ ...p, [id]: { ...p[id], ...cambio } }))

  async function enviar() {
    const items = ordenadas
      .filter((s) => filas[s.id]?.habilitada)
      .map((s) => ({ salidaId: s.id, nombre: filas[s.id].nombre.trim() }))
    setGuardando(true)
    try {
      const r = await guardar(items)
      if (r.ok) {
        toast.success('Salidas de vigilancia guardadas')
        router.refresh()
      } else toast.error(r.error)
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <ul className="space-y-2">
        {ordenadas.map((s) => {
          const f = filas[s.id] ?? { habilitada: false, nombre: aliasDe(s) }
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-3">
              <label className="flex w-56 items-center gap-2 text-sm">
                <Checkbox
                  checked={f.habilitada}
                  onCheckedChange={(v) => cambiar(s.id, { habilitada: v === true })}
                  aria-label={`Habilitar ${s.panelCodigo} · ${aliasDe(s)}`}
                />
                <span className="truncate">
                  Habilitar <span className="text-secondary-foreground">{s.panelCodigo} · {aliasDe(s)}</span>
                </span>
              </label>
              <Input
                className="w-64"
                value={f.nombre}
                maxLength={NOMBRE_SALIDA_MAX}
                disabled={!f.habilitada}
                aria-label={`Nombre de ${s.panelCodigo} · ${aliasDe(s)}`}
                onChange={(e) => cambiar(s.id, { nombre: e.target.value })}
              />
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            setFilas((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...v, habilitada: true }])))
          }
        >
          Seleccionar todas
        </Button>
        <Button type="button" onClick={enviar} loading={guardando}>
          Guardar salidas
        </Button>
      </div>
    </div>
  )
}
