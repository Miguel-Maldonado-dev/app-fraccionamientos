import { toast } from 'sonner'
import type { ActionResult } from '@/lib/action-result'

/** Ejecuta una acción mostrando el resultado en un toast; devuelve los datos si salió bien. */
export async function ejecutar<T>(promesa: Promise<ActionResult<T>>, exito: string): Promise<{ data: T } | null> {
  try {
    const r = await promesa
    if (!r.ok) {
      toast.error(r.error)
      return null
    }
    toast.success(exito)
    return { data: r.data }
  } catch {
    toast.error('Ocurrió un error inesperado. Intenta de nuevo.')
    return null
  }
}
