import { getTenantContext } from '@/lib/auth/tenant-context'
import { createClient } from '@/lib/supabase/server'
import { listPagosEnLinea } from '../queries'
import { pagosEnLineaFiltroSchema } from '../schemas'
import { PagosEnLineaFiltros } from './pagos-en-linea-filtros'
import { PagosEnLineaResultado } from './pagos-en-linea-resultado'

export async function PagosEnLineaTab({ inicio, fin }: { inicio?: string; fin?: string }) {
  const supabase = await createClient()
  const parsed = pagosEnLineaFiltroSchema.safeParse({ inicio, fin })
  const [ctx, rows] = await Promise.all([
    getTenantContext(),
    parsed.success ? listPagosEnLinea(supabase, parsed.data) : null,
  ])

  return (
    <div className="space-y-6">
      <PagosEnLineaFiltros inicio={inicio} fin={fin} />
      {rows && parsed.success && (
        <PagosEnLineaResultado
          rows={rows}
          exportar={{
            fraccionamiento: ctx?.fraccionamiento?.nombre ?? '',
            inicio: parsed.data.inicio,
            fin: parsed.data.fin,
          }}
        />
      )}
    </div>
  )
}
