'use client'

import type { TipoCarga } from '../tipos'
import { BloqueCarga, type AccionesCarga } from './bloque-carga'

export const MSG_ORDEN_CARGA =
  'Orden sugerido: 1) asigna la instalación de access-core, 2) crea los tipos de cuota en Cobro, 3) carga los domicilios, 4) carga tarjetas y controles (necesitan que el domicilio exista).'

const BLOQUES: { tipo: TipoCarga; titulo: string; descripcion: string }[] = [
  {
    tipo: 'domicilios',
    titulo: '1. Domicilios',
    descripcion: 'Dirección, residente y teléfono. Con teléfono se crea la cuenta de la app con contraseña temporal.',
  },
  { tipo: 'tarjetas', titulo: '2. Tarjetas', descripcion: 'Tarjetas de proximidad por domicilio (número decimal).' },
  { tipo: 'controles', titulo: '3. Controles', descripcion: 'Controles RF por domicilio, con el código de cada botón.' },
]

/** Pestaña "Carga masiva" de la consola: un bloque por tipo de archivo, en el orden en que se deben cargar. */
export function CargaMasivaTab({ fraccionamiento, acciones }: { fraccionamiento: string; acciones: AccionesCarga }) {
  return (
    <div className="space-y-4">
      <p className="text-sm text-secondary-foreground">{MSG_ORDEN_CARGA}</p>
      {BLOQUES.map((b) => (
        <BloqueCarga key={b.tipo} {...b} fraccionamiento={fraccionamiento} acciones={acciones} />
      ))}
    </div>
  )
}
