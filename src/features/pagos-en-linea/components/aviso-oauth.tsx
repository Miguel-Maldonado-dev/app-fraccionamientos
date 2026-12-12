'use client'

import { useEffect, useRef } from 'react'
import { toast } from 'sonner'

/** Muestra una sola vez el resultado del regreso de OAuth (los parámetros quedan en la URL). */
export function AvisoOAuth({ ok, mensaje }: { ok: boolean; mensaje: string }) {
  const mostrado = useRef(false)
  useEffect(() => {
    if (mostrado.current) return
    mostrado.current = true
    if (ok) toast.success(mensaje)
    else toast.error(mensaje)
  }, [ok, mensaje])
  return null
}
