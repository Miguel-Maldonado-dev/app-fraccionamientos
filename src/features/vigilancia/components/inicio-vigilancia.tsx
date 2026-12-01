import Link from 'next/link'
import { DoorOpen, House, QrCode } from 'lucide-react'
import { SectionCard } from '@/components/section-card'
import { Button } from '@/components/ui/button'
import type { AperturaBitacora, PasesHoy } from '../queries'
import { etiquetaMotivo, etiquetaResultado, formatoHora } from './formato'

/** Inicio de vigilancia (spec 2026-11-30 §4.5): sin datos financieros. */
export function InicioVigilancia({
  aperturas,
  totalAperturas,
  pases,
}: {
  aperturas: AperturaBitacora[]
  totalAperturas: number
  pases: PasesHoy
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/aperturas">
            <DoorOpen /> Aperturas
          </Link>
        </Button>
        <Button asChild variant="secondary">
          <Link href="/domicilios">
            <House /> Domicilios
          </Link>
        </Button>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Mis aperturas de hoy" icon={DoorOpen} stats={<span className="text-2xl font-semibold">{totalAperturas}</span>}>
          {aperturas.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aún no has hecho aperturas hoy.</p>
          ) : (
            <ul className="divide-y text-sm" aria-label="Últimas aperturas">
              {aperturas.slice(0, 5).map((a) => (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-medium tabular-nums">{formatoHora(a.fecha)}</span>
                  <span className="flex-1">{a.acceso ?? 'Acceso eliminado'}</span>
                  <span className="text-muted-foreground">
                    {etiquetaMotivo(a.motivo)}
                    {a.domicilio ? ` · ${a.domicilio}` : ''} · {etiquetaResultado(a.resultado)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
        <SectionCard
          title="Pases QR vigentes hoy"
          icon={QrCode}
          stats={pases.ok ? <span className="text-2xl font-semibold">{pases.pases.length}</span> : undefined}
        >
          {!pases.ok ? (
            <p role="alert" className="text-sm text-warning-foreground">
              No se pudieron consultar los pases en este momento.
            </p>
          ) : pases.pases.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay pases vigentes hoy.</p>
          ) : (
            <ul className="divide-y text-sm" aria-label="Pases vigentes">
              {pases.pases.map((p) => (
                <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span className="font-medium">{p.domicilio ?? 'Domicilio desconocido'}</span>
                  <span className="flex-1">{p.nombre}</span>
                  <span className="text-muted-foreground">hasta {formatoHora(p.hasta)}</span>
                </li>
              ))}
            </ul>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
