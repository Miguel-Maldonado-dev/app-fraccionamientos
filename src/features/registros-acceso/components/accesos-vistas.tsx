'use client'

import { usePathname, useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ETIQUETA_VISTA, VISTAS_APP, type VistaAccesos } from '../vistas'

/** Pestañas de Accesos (por omisión Registros / Sincronización; la consola agrega Configuración); la vista activa vive en `?vista=` (más los `fijos`, p. ej. `tab`). */
export function AccesosVistas({
  vista,
  fijos = {},
  vistas = VISTAS_APP,
  children,
}: {
  vista: VistaAccesos
  fijos?: Record<string, string>
  vistas?: readonly VistaAccesos[]
  children: ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  return (
    <Tabs
      value={vista}
      onValueChange={(v) => router.replace(`${pathname}?${new URLSearchParams({ ...fijos, vista: v })}`)}
      className="space-y-4"
    >
      <TabsList>
        {vistas.map((v) => (
          <TabsTrigger key={v} value={v}>
            {ETIQUETA_VISTA[v]}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value={vista}>{children}</TabsContent>
    </Tabs>
  )
}
