"use client"

import * as React from "react"
import { cn } from "@/lib/utils"

/**
 * Etiqueta cada celda con el encabezado de su columna para que, en celular, la tabla se vea como
 * lista de tarjetas (clase `tabla-tarjetas` en globals.css): la primera columna encabeza la tarjeta
 * (`data-titulo`), "Acciones" va al pie (`data-acciones`) y el resto se muestra "etiqueta: valor".
 * Respeta las celdas que ya traen sus propios atributos.
 */
function etiquetarCeldas(tabla: HTMLTableElement) {
  const encabezados = Array.from(tabla.tHead?.rows[0]?.cells ?? []).map((th) => th.textContent?.trim() ?? "")
  if (encabezados.length === 0) return
  for (const cuerpo of Array.from(tabla.tBodies)) {
    for (const fila of Array.from(cuerpo.rows)) {
      const conTitulo = fila.querySelector(":scope > [data-titulo]") !== null
      let columna = 0
      for (const celda of Array.from(fila.cells)) {
        const propia =
          celda.hasAttribute("data-label") ||
          celda.hasAttribute("data-titulo") ||
          celda.hasAttribute("data-acciones") ||
          celda.hasAttribute("data-oculto-tarjeta")
        if (!propia) {
          const encabezado = encabezados[columna] ?? ""
          if (columna === 0 && !conTitulo && celda.colSpan < encabezados.length) celda.setAttribute("data-titulo", "")
          else if (/^acciones$/i.test(encabezado)) celda.setAttribute("data-acciones", "")
          else if (/^acciones$/i.test(encabezado) === false && encabezado && celda.colSpan < encabezados.length)
            celda.setAttribute("data-label", encabezado)
        }
        columna += celda.colSpan
      }
    }
  }
}

function Table({
  className,
  tarjetas = true,
  ...props
}: React.ComponentProps<"table"> & {
  /** En celular, mostrar cada fila como tarjeta (por defecto). `false` la deja como tabla. */
  tarjetas?: boolean
}) {
  const ref = React.useRef<HTMLTableElement>(null)
  React.useLayoutEffect(() => {
    const tabla = ref.current
    if (!tarjetas || !tabla) return
    etiquetarCeldas(tabla)
    // Filas nuevas (paginación, filtros): solo cambios de hijos, no de atributos, para no ciclar.
    const observador = new MutationObserver(() => etiquetarCeldas(tabla))
    observador.observe(tabla, { childList: true, subtree: true })
    return () => observador.disconnect()
  }, [tarjetas])
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        ref={ref}
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", tarjetas && "tabla-tarjetas", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("bg-muted [&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "h-12 border-b border-border transition-colors hover:bg-muted/60 has-aria-expanded:bg-muted/60 data-[state=selected]:bg-muted last:border-0",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-11 px-4 text-left align-middle text-xs font-medium whitespace-nowrap text-secondary-foreground [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "px-4 py-3 align-middle text-sm whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
