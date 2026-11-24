'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'
import { limitesDomicilioSchema, MSG_LIMITES_GUARDADOS, type LimitesDomicilio } from '../limites'

const CAMPOS: { clave: keyof LimitesDomicilio; id: string; label: string }[] = [
  { clave: 'maxResidentes', id: 'max-residentes', label: 'Residentes por domicilio' },
  { clave: 'maxTarjetas', id: 'max-tarjetas', label: 'Tarjetas por domicilio' },
  { clave: 'maxControles', id: 'max-controles', label: 'Controles por domicilio' },
]

const aNumero = (texto: string) => (texto.trim() === '' ? Number.NaN : Number(texto))

/** Consola: topes de residentes, tarjetas y controles por domicilio. */
export function LimitesDomicilioForm({
  limites,
  guardar,
}: {
  limites: LimitesDomicilio
  guardar: (limites: LimitesDomicilio) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [textos, setTextos] = useState<Record<keyof LimitesDomicilio, string>>({
    maxResidentes: String(limites.maxResidentes),
    maxTarjetas: String(limites.maxTarjetas),
    maxControles: String(limites.maxControles),
  })
  const [errores, setErrores] = useState<Partial<Record<keyof LimitesDomicilio, string>>>({})
  const [guardando, setGuardando] = useState(false)

  async function onGuardar() {
    const parsed = limitesDomicilioSchema.safeParse({
      maxResidentes: aNumero(textos.maxResidentes),
      maxTarjetas: aNumero(textos.maxTarjetas),
      maxControles: aNumero(textos.maxControles),
    })
    if (!parsed.success) {
      const nuevos: Partial<Record<keyof LimitesDomicilio, string>> = {}
      for (const issue of parsed.error.issues) nuevos[issue.path[0] as keyof LimitesDomicilio] ??= issue.message
      setErrores(nuevos)
      return
    }
    setErrores({})
    setGuardando(true)
    try {
      const result = await guardar(parsed.data)
      if (result.ok) {
        toast.success(MSG_LIMITES_GUARDADOS)
        router.refresh()
      } else {
        toast.error(result.error)
      }
    } finally {
      setGuardando(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {CAMPOS.map(({ clave, id, label }) => (
          <div key={clave} className="space-y-1.5">
            <Label htmlFor={id}>{label}</Label>
            <Input
              id={id}
              type="number"
              inputMode="numeric"
              min={1}
              max={50}
              value={textos[clave]}
              onChange={(e) => setTextos((prev) => ({ ...prev, [clave]: e.target.value }))}
            />
            {errores[clave] && <p className="text-xs text-danger-foreground">{errores[clave]}</p>}
          </div>
        ))}
      </div>
      <p className="text-xs text-secondary-foreground">
        Del 1 al 50. Los teléfonos de acceso usan el tope de residentes. Bajar un tope no quita lo que ya existe; solo
        impide agregar más.
      </p>
      <Button type="button" onClick={onGuardar} loading={guardando}>
        Guardar
      </Button>
    </div>
  )
}
