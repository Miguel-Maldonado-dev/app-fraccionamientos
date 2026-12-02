'use client'

import { useEffect } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'

/** "Mostrando 51–100 de 1,234" con Anterior/Siguiente; cambia `?pagina=` y conserva los demás parámetros. */
export function Paginador({
  pagina,
  paginas,
  total,
  tamano = 50,
}: {
  pagina: number
  paginas: number
  total: number
  tamano?: number
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  // `?pagina=` fuera de rango (o inválida): el servidor mostró otra página; se corrige la URL.
  const enUrl = searchParams.get('pagina')
  const esperada = pagina > 1 ? String(pagina) : null
  useEffect(() => {
    if (enUrl === null || enUrl === esperada) return
    const params = new URLSearchParams(searchParams.toString())
    if (esperada) params.set('pagina', esperada)
    else params.delete('pagina')
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }, [enUrl, esperada, searchParams, pathname, router])

  if (paginas <= 1) return null

  const desde = (pagina - 1) * tamano + 1
  const hasta = Math.min(pagina * tamano, total)

  function ir(destino: number) {
    const params = new URLSearchParams(searchParams.toString())
    if (destino <= 1) params.delete('pagina')
    else params.set('pagina', String(destino))
    const qs = params.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  return (
    <nav aria-label="Paginación" className="flex items-center justify-between gap-3 px-1 py-3 text-sm">
      <p className="text-muted-foreground">
        Mostrando {desde.toLocaleString('es-MX')}–{hasta.toLocaleString('es-MX')} de {total.toLocaleString('es-MX')}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" size="sm" disabled={pagina <= 1} onClick={() => ir(pagina - 1)}>
          Anterior
        </Button>
        <Button type="button" variant="secondary" size="sm" disabled={pagina >= paginas} onClick={() => ir(pagina + 1)}>
          Siguiente
        </Button>
      </div>
    </nav>
  )
}
