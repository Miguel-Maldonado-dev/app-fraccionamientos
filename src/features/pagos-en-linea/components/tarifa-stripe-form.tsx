'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ActionResult } from '@/lib/action-result'
import type { Tarifa } from '../calculo'

/** Tarifa de Stripe de la plataforma: porcentaje (se captura en %) y monto fijo, ambos antes de IVA. */
export function TarifaStripeForm({
  tarifa,
  guardar,
}: {
  tarifa: Tarifa
  guardar: (input: Tarifa) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [pct, setPct] = useState(String(Number((tarifa.pct * 100).toFixed(3))))
  const [fijo, setFijo] = useState(tarifa.fijo.toFixed(2))
  const [guardando, setGuardando] = useState(false)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    const p = Number(pct)
    const f = Number(fijo)
    if (pct.trim() === '' || fijo.trim() === '' || !Number.isFinite(p) || !Number.isFinite(f)) {
      toast.error('Captura el porcentaje y el monto fijo.')
      return
    }
    setGuardando(true)
    try {
      const r = await guardar({ pct: p / 100, fijo: f })
      if (!r.ok) {
        toast.error(r.error)
        return
      }
      toast.success('Se guardó la tarifa de Stripe.')
      router.refresh()
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="flex flex-wrap items-end gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="tarifa-pct">Porcentaje (%)</Label>
        <Input id="tarifa-pct" inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} className="w-32" />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="tarifa-fijo">Fijo (MXN)</Label>
        <Input id="tarifa-fijo" inputMode="decimal" value={fijo} onChange={(e) => setFijo(e.target.value)} className="w-32" />
      </div>
      <Button type="submit" disabled={guardando}>
        Guardar
      </Button>
      <p className="w-full text-xs text-muted-foreground">Se suma 16 % de IVA sobre la comisión.</p>
    </form>
  )
}
