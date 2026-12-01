import Link from 'next/link'
import { FilterX, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import type { AperturaBitacora, ConsultaTelefono } from '../queries'
import { etiquetaMotivo, etiquetaResultado, formatoFechaHora } from './formato'

/** Filtro de fechas (formulario GET) de las bitácoras de vigilancia. */
export function FiltroFechas({
  desde,
  hasta,
  basePath,
  fijos,
  error,
}: {
  desde: string
  hasta: string
  basePath: string
  fijos: Record<string, string>
  error?: string | null
}) {
  return (
    <Card className="gap-3 p-4">
      <form method="get" action={basePath} className="flex flex-row flex-wrap items-end gap-3" aria-label="Filtro de fechas">
        {Object.entries(fijos).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <div className="flex min-w-[140px] flex-col gap-1.5">
          <Label htmlFor="bit-desde" className="text-xs font-medium text-muted-foreground">Desde</Label>
          <Input id="bit-desde" name="desde" type="date" defaultValue={desde} required />
        </div>
        <div className="flex min-w-[140px] flex-col gap-1.5">
          <Label htmlFor="bit-hasta" className="text-xs font-medium text-muted-foreground">Hasta</Label>
          <Input id="bit-hasta" name="hasta" type="date" defaultValue={hasta} required />
        </div>
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            <Search /> Aplicar
          </Button>
          <Button asChild variant="secondary" size="sm">
            <Link href={`${basePath}?${new URLSearchParams(fijos)}`}>
              <FilterX /> Limpiar
            </Link>
          </Button>
        </div>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </Card>
  )
}

const Vacio = ({ cols, texto = 'No hay registros en estas fechas.' }: { cols: number; texto?: string }) => (
  <TableRow>
    <TableCell colSpan={cols} className="text-center text-muted-foreground">
      {texto}
    </TableCell>
  </TableRow>
)

export function TablaAperturasVigilancia({
  filas,
  conGuardia = true,
  titulo = 'Aperturas de vigilancia',
  vacio,
}: {
  filas: AperturaBitacora[]
  /** En la caseta son las del propio guardia: sin columna Guardia. */
  conGuardia?: boolean
  titulo?: string
  vacio?: string
}) {
  const cols = conGuardia ? 6 : 5
  return (
    <Card className="overflow-x-auto p-0">
      <Table aria-label={titulo}>
        <TableHeader>
          <TableRow>
            <TableHead>Fecha</TableHead>
            {conGuardia ? <TableHead>Guardia</TableHead> : null}
            <TableHead>Acceso</TableHead>
            <TableHead>Motivo</TableHead>
            <TableHead>Domicilio</TableHead>
            <TableHead>Resultado</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filas.length === 0 ? (
            <Vacio cols={cols} texto={vacio} />
          ) : (
            filas.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="tabular-nums">{formatoFechaHora(f.fecha)}</TableCell>
                {conGuardia ? <TableCell>{f.guardia ?? '—'}</TableCell> : null}
                <TableCell>{f.acceso ?? 'Acceso eliminado'}</TableCell>
                <TableCell>
                  {etiquetaMotivo(f.motivo)}
                  {f.nota ? <span className="block text-xs text-muted-foreground">{f.nota}</span> : null}
                </TableCell>
                <TableCell>{f.domicilio ?? '—'}</TableCell>
                <TableCell>{etiquetaResultado(f.resultado)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </Card>
  )
}

export function TablaConsultasTelefono({ filas }: { filas: ConsultaTelefono[] }) {
  return (
    <Card className="overflow-x-auto p-0">
      <Table aria-label="Consultas de teléfono">
        <TableHeader>
          <TableRow>
            <TableHead>Fecha</TableHead>
            <TableHead>Guardia</TableHead>
            <TableHead>Domicilio</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filas.length === 0 ? (
            <Vacio cols={3} />
          ) : (
            filas.map((f) => (
              <TableRow key={f.id}>
                <TableCell className="tabular-nums">{formatoFechaHora(f.fecha)}</TableCell>
                <TableCell>{f.guardia ?? '—'}</TableCell>
                <TableCell>{f.domicilio ?? '—'}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </Card>
  )
}
