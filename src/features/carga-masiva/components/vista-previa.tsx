import { Badge, type BadgeVariant } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHeader, TableRow } from '@/components/ui/table'
import { CARD_TABLE_HEAD_ROW, CardTableHead } from '@/components/card-table-head'

export type EstadoVista = 'crear' | 'omitir' | 'error' | 'creado' | 'omitido' | 'pendiente'

export type FilaVista = { fila: number; estado: EstadoVista; motivo?: string; advertencias: string[]; datos: string }

const ESTADO: Record<EstadoVista, { texto: string; variante: BadgeVariant }> = {
  crear: { texto: 'Crear', variante: 'primary' },
  omitir: { texto: 'Omitir', variante: 'neutral' },
  error: { texto: 'Error', variante: 'danger' },
  creado: { texto: 'Creado', variante: 'success' },
  omitido: { texto: 'Omitido', variante: 'neutral' },
  pendiente: { texto: 'Sin importar', variante: 'warning' },
}

/** Tabla de filas del archivo (vista previa o resultado de la importación). */
export function VistaPrevia({ filas }: { filas: readonly FilaVista[] }) {
  return (
    <div className="max-h-[28rem] overflow-auto rounded-lg">
      <Table>
        <TableHeader>
          <TableRow className={CARD_TABLE_HEAD_ROW}>
            <CardTableHead className="w-16">Fila</CardTableHead>
            <CardTableHead className="w-28">Estado</CardTableHead>
            <CardTableHead>Datos</CardTableHead>
            <CardTableHead>Motivo / advertencias</CardTableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filas.map((f) => {
            const e = ESTADO[f.estado]
            return (
              <TableRow key={f.fila} data-estado={f.estado}>
                <TableCell className="tabular-nums text-muted-foreground">{f.fila}</TableCell>
                <TableCell>
                  <Badge variant={e.variante} dot>
                    {e.texto}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-normal">{f.datos}</TableCell>
                <TableCell className="whitespace-normal text-sm">
                  {f.motivo ? <p className={f.estado === 'error' ? 'text-danger-foreground' : undefined}>{f.motivo}</p> : null}
                  {f.advertencias.map((a) => (
                    <p key={a} className="text-warning-foreground">
                      {a}
                    </p>
                  ))}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}
