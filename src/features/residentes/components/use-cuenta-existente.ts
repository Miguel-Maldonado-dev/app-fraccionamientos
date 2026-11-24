'use client'

import { useEffect, useState } from 'react'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { telefonoTieneCuenta } from '../cuentas-actions'
import { normalizarTelefono } from '../telefono'

export const MSG_TELEFONO_CON_CUENTA =
  'Este teléfono ya tiene cuenta en la app: se vinculará y el residente entra con su contraseña actual.'

/** `true` si el teléfono (válido) ya tiene cuenta; `false` si no o mientras no se sepa. */
export function useCuentaExistente(telefono: string, activo: boolean): boolean {
  const tel = useDebouncedValue(activo ? normalizarTelefono(telefono) : null, 400)
  const [resultado, setResultado] = useState<{ tel: string; existe: boolean } | null>(null)
  useEffect(() => {
    if (tel === null) return
    let vigente = true
    telefonoTieneCuenta(tel)
      .then((r) => vigente && setResultado({ tel, existe: r.ok && r.data }))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [tel])
  return tel !== null && resultado?.tel === tel && resultado.existe
}
