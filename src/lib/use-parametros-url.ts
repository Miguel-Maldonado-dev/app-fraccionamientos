'use client'

import { useEffect, useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useDebouncedValue } from '@/lib/use-debounced-value'

/**
 * Lee y escribe filtros en la URL. Cada cambio regresa a la página 1 (quita `?pagina=`)
 * y reemplaza la entrada del historial.
 */
export function useParametrosUrl() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  function actualizar(cambios: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString())
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor === null || valor === '') params.delete(clave)
      else params.set(clave, valor)
    }
    params.delete('pagina')
    const qs = params.toString()
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
  }

  return { valor: (clave: string) => searchParams.get(clave), actualizar }
}

/** Búsqueda con retraso de 300 ms que escribe `?q=` (u otro parámetro) y regresa a la página 1. */
export function useBusquedaUrl(param = 'q') {
  const { valor, actualizar } = useParametrosUrl()
  const enUrl = valor(param) ?? ''
  const [texto, setTexto] = useState(enUrl)
  const retrasado = useDebouncedValue(texto, 300)

  // Atrás/adelante o un enlace con otro `?q=`: el cuadro toma el valor de la URL. Si el cambio lo
  // escribió este hook (coincide con lo retrasado), se conserva lo que el usuario sigue tecleando.
  const [urlPrevia, setUrlPrevia] = useState(enUrl)
  if (urlPrevia !== enUrl) {
    setUrlPrevia(enUrl)
    if (enUrl.trim() !== retrasado.trim()) setTexto(enUrl)
  }

  useEffect(() => {
    if (retrasado.trim() !== enUrl.trim()) actualizar({ [param]: retrasado.trim() || null })
    // Solo reacciona al texto escrito; `enUrl` y `actualizar` cambian con la URL.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retrasado])

  return { texto, setTexto }
}
