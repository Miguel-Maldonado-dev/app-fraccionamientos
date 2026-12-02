'use client'

import { CARD_TABLE_HEAD_ROW } from './card-table-head'

import { useId, useMemo, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  ChevronUp,
  type LucideIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { EmptyState } from './empty-state'

type SortValue = string | number | null

export type Column<T> = {
  key: string
  header: string
  cell: (row: T) => ReactNode
  className?: string
  sortValue?: (row: T) => SortValue
  align?: 'left' | 'right'
  hideBelow?: 'sm' | 'md' | 'lg'
  /** Ícono decorativo antes del encabezado; solo se muestra con `variante="tarjeta"`. */
  icon?: LucideIcon
  /**
   * En celular (fila como tarjeta): `'titulo'` encabeza la tarjeta; `false` no se muestra (el dato está
   * en el detalle). Por defecto la primera columna es el título y las columnas con `hideBelow` no se muestran.
   */
  tarjeta?: 'titulo' | false
}

/** Celular (< 640 px): las tablas se ven como tarjetas y sin paginación. */
const CONSULTA_CELULAR = '(width < 40rem)'
const hayMatchMedia = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
function suscribirCelular(avisar: () => void) {
  if (!hayMatchMedia()) return () => {}
  const mq = window.matchMedia(CONSULTA_CELULAR)
  mq.addEventListener('change', avisar)
  return () => mq.removeEventListener('change', avisar)
}
function useEsCelular() {
  return useSyncExternalStore(
    suscribirCelular,
    () => hayMatchMedia() && window.matchMedia(CONSULTA_CELULAR).matches,
    () => false,
  )
}

function atributosTarjeta<T>(c: Column<T>) {
  if (c.tarjeta === 'titulo') return { 'data-titulo': '' }
  if (c.tarjeta === false) return { 'data-oculto-tarjeta': '' }
  return {}
}

type SortState = { key: string; dir: 'asc' | 'desc' } | null

const DEFAULT_PAGE_SIZE_OPTIONS = [10, 25, 50]

const HIDE_BELOW_CLASS = {
  sm: 'hidden sm:table-cell',
  md: 'hidden md:table-cell',
  lg: 'hidden lg:table-cell',
} as const

function columnClass<T>(c: Column<T>) {
  return cn(c.hideBelow && HIDE_BELOW_CLASS[c.hideBelow], c.align === 'right' && 'text-right', c.className)
}

function compareValues(a: SortValue | undefined, b: SortValue | undefined, dir: 'asc' | 'desc') {
  const aNull = a == null || (typeof a === 'number' && Number.isNaN(a))
  const bNull = b == null || (typeof b === 'number' && Number.isNaN(b))
  // Los nulos (y NaN) van siempre al final, sin importar la dirección.
  if (aNull || bNull) return aNull === bNull ? 0 : aNull ? 1 : -1
  const result =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' })
  return dir === 'asc' ? result : -result
}

/** Páginas visibles: 1, última y actual ±2; `null` marca un hueco (elipsis). */
function pageWindow(current: number, totalPages: number): (number | null)[] {
  const pages: (number | null)[] = []
  let prev = 0
  for (let p = 1; p <= totalPages; p++) {
    if (p !== 1 && p !== totalPages && Math.abs(p - current) > 2) continue
    if (p - prev > 1) pages.push(null)
    pages.push(p)
    prev = p
  }
  return pages
}

const INTERACTIVE = 'a, button, input, select, textarea, label, [role="menuitem"], [role="checkbox"]'

/**
 * Fila que abre `href` al hacer clic en cualquier parte. Va en un componente aparte para que
 * `useRouter` solo se use en tablas con filas clicables. Los controles propios de la fila
 * (enlaces, botones, menús) conservan su comportamiento, y también la selección de texto.
 */
function LinkRow({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter()

  function onClick(e: MouseEvent<HTMLTableRowElement>) {
    const target = e.target as Element
    // Los menús y diálogos se montan en un portal, pero sus clics también llegan aquí.
    if (!e.currentTarget.contains(target) || target.closest(INTERACTIVE)) return
    if (window.getSelection()?.toString()) return
    if (e.metaKey || e.ctrlKey) {
      window.open(href, '_blank', 'noopener')
      return
    }
    router.push(href)
  }

  return (
    <TableRow className="cursor-pointer" onClick={onClick}>
      {children}
    </TableRow>
  )
}

function ariaSort(sort: SortState, key: string) {
  if (sort?.key !== key) return 'none'
  return sort.dir === 'asc' ? 'ascending' : 'descending'
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  pageSize = 10,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  entityLabel = 'registros',
  emptyTitle,
  emptyDescription,
  emptyAction,
  toolbar,
  rowHref,
  variante = 'pagina',
  paginacionLocal = true,
}: {
  columns: Column<T>[]
  rows: T[]
  getRowKey: (row: T) => string | number
  pageSize?: number
  pageSizeOptions?: number[]
  entityLabel?: string
  emptyTitle?: string
  emptyDescription?: string
  emptyAction?: ReactNode
  toolbar?: ReactNode
  /** Ruta que se abre al hacer clic en la fila; sin ruta, la fila no es clicable. */
  rowHref?: (row: T) => string | undefined
  /** `'tarjeta'`: encabezado redondeado con íconos, para tablas dentro de `SectionCard`. */
  variante?: 'pagina' | 'tarjeta'
  /** `false`: la lista ya viene paginada del servidor; se muestran todas las filas y no hay pie de paginación. */
  paginacionLocal?: boolean
}) {
  const tarjeta = variante === 'tarjeta'
  const pageSizeId = useId()
  const [page, setPage] = useState(1)
  const [size, setSize] = useState(pageSize)
  const [sort, setSort] = useState<SortState>(null)
  const celular = useEsCelular()

  // Ajuste de estado durante el render: volver a la página 1 si cambian filas, orden o tamaño.
  const [prev, setPrev] = useState({ rows, sort, size })
  if (prev.rows !== rows || prev.sort !== sort || prev.size !== size) {
    setPrev({ rows, sort, size })
    setPage(1)
  }

  const sorted = useMemo(() => {
    if (!sort || !paginacionLocal) return rows
    const getValue = columns.find((c) => c.key === sort.key)?.sortValue
    if (!getValue) return rows
    return rows
      .map((row) => ({ row, value: getValue(row) }))
      .sort((a, b) => compareValues(a.value, b.value, sort.dir))
      .map((entry) => entry.row)
  }, [rows, columns, sort, paginacionLocal])

  if (rows.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />
  }

  const total = sorted.length
  // En celular se muestra la lista completa, sin paginación.
  const efectivo = celular || !paginacionLocal ? Math.max(total, 1) : size
  const totalPages = Math.max(1, Math.ceil(total / efectivo))
  const current = Math.min(page, totalPages)
  const start = (current - 1) * efectivo
  const visible = sorted.slice(start, start + efectivo)
  const desde = start + 1
  const hasta = start + visible.length
  const isFirst = current <= 1
  const isLast = current >= totalPages

  // Con paginación del servidor, ordenar solo reordenaría la página visible: sin orden por columna.
  const ordenable = (c: Column<T>) => paginacionLocal && Boolean(c.sortValue)

  function toggleSort(key: string) {
    setSort((s) => {
      if (s?.key !== key) return { key, dir: 'asc' }
      return s.dir === 'asc' ? { key, dir: 'desc' } : null
    })
  }

  return (
    <div>
      {toolbar ? <div className="px-4 py-3">{toolbar}</div> : null}
      <div className={cn('overflow-x-auto', tarjeta && 'sm:px-5')}>
        <Table>
          <TableHeader className={tarjeta ? '[&_tr]:border-b-0' : undefined}>
            <TableRow
              className={tarjeta ? CARD_TABLE_HEAD_ROW : 'bg-muted hover:bg-muted'}
              data-variante={tarjeta ? 'tarjeta' : undefined}
            >
              {columns.map((c) => {
                const active = sort?.key === c.key ? sort.dir : null
                const SortIcon = active === 'asc' ? ChevronUp : active === 'desc' ? ChevronDown : ChevronsUpDown
                const HeaderIcon = tarjeta ? c.icon : undefined
                const header = HeaderIcon ? (
                  <span className="inline-flex items-center gap-2 align-middle">
                    <HeaderIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    {c.header}
                  </span>
                ) : (
                  c.header
                )
                return (
                  <TableHead
                    key={c.key}
                    className={cn(tarjeta && 'font-medium leading-none text-foreground', columnClass(c))}
                    aria-sort={ordenable(c) ? ariaSort(sort, c.key) : undefined}
                  >
                    {ordenable(c) ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.key)}
                        className={cn(
                          'inline-flex min-h-10 items-center gap-1 rounded-sm font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                          tarjeta && 'align-middle',
                          active && 'text-foreground',
                        )}
                      >
                        {header}
                        <SortIcon className="size-3.5" aria-hidden="true" />
                      </button>
                    ) : (
                      header
                    )}
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map((row) => {
              const cells = columns.map((c) => (
                <TableCell key={c.key} className={columnClass(c)} {...atributosTarjeta(c)}>
                  {c.cell(row)}
                </TableCell>
              ))
              const href = rowHref?.(row)
              return href ? (
                <LinkRow key={getRowKey(row)} href={href}>
                  {cells}
                </LinkRow>
              ) : (
                <TableRow key={getRowKey(row)}>{cells}</TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>
      {paginacionLocal ? (
      <div className="hidden flex-col gap-3 border-t border-border px-4 py-3 sm:flex md:flex-row md:items-center md:justify-between">
        <p className="text-[13px] text-muted-foreground">
          Mostrando {desde} a {hasta} de {total} {entityLabel}
        </p>
        <div className="hidden items-center gap-3 md:flex">
          <div className="flex items-center gap-2">
            <Label htmlFor={pageSizeId} className="text-[13px] font-normal text-muted-foreground">
              Filas por página
            </Label>
            <Select value={String(size)} onValueChange={(v) => setSize(Number(v))}>
              <SelectTrigger id={pageSizeId} className="w-[72px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {pageSizeOptions.map((o) => (
                  <SelectItem key={o} value={String(o)}>
                    {o}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <nav aria-label="Paginación" className="flex items-center gap-1">
            <Button variant="secondary" size="icon-sm" aria-label="Primera página" disabled={isFirst} onClick={() => setPage(1)}>
              <ChevronsLeft />
            </Button>
            <Button
              variant="secondary"
              size="icon-sm"
              aria-label="Página anterior"
              disabled={isFirst}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft />
            </Button>
            {pageWindow(current, totalPages).map((p, i) =>
              p === null ? (
                <span key={`gap-${i}`} aria-hidden="true" className="px-1 text-[13px] text-muted-foreground">
                  …
                </span>
              ) : (
                <Button
                  key={p}
                  variant={p === current ? 'default' : 'secondary'}
                  size="icon-sm"
                  aria-label={`Página ${p}`}
                  aria-current={p === current ? 'page' : undefined}
                  onClick={() => setPage(p)}
                >
                  {p}
                </Button>
              ),
            )}
            <Button
              variant="secondary"
              size="icon-sm"
              aria-label="Página siguiente"
              disabled={isLast}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight />
            </Button>
            <Button
              variant="secondary"
              size="icon-sm"
              aria-label="Última página"
              disabled={isLast}
              onClick={() => setPage(totalPages)}
            >
              <ChevronsRight />
            </Button>
          </nav>
        </div>
        <div className="flex items-center justify-between gap-2 md:hidden">
          <Button variant="secondary" disabled={isFirst} onClick={() => setPage(current - 1)}>
            Anterior
          </Button>
          <span className="text-[13px] text-muted-foreground">
            Página {current} de {totalPages}
          </span>
          <Button variant="secondary" disabled={isLast} onClick={() => setPage(current + 1)}>
            Siguiente
          </Button>
        </div>
      </div>
      ) : null}
    </div>
  )
}
