import { CalendarDays, House, KeyRound, Users } from 'lucide-react'
import type { PasePublico } from '../publico'

/* Colores fijos (iguales a la app): la tarjeta siempre es clara para el lector de QR. */
const C = {
  navy: '#0B1F49',
  gris: '#5B6B82',
  azul: '#1E88E5',
  borde: '#E3EAF3',
  fondo: '#F4F8FD',
  pildora: '#EAF3FD',
}
const CHIP: Record<string, { fondo: string; texto: string }> = {
  active: { fondo: '#DFF6E7', texto: '#17803D' },
  pending: { fondo: '#FFF1D6', texto: '#A86100' },
  expired: { fondo: '#ECEFF3', texto: '#5B6B82' },
}
const ESTADOS: Record<string, string> = { active: 'Activo', pending: 'Pendiente', expired: 'Vencido' }
const ZONA = 'America/Mexico_City'

const dia = (iso: string) =>
  new Date(iso)
    .toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: ZONA })
    .replace('.', '')
const hora = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: ZONA })
const usos = (n: number) => `${n} ${n === 1 ? 'uso' : 'usos'}`

function Fecha({ etiqueta, iso }: { etiqueta: string; iso: string }) {
  return (
    <div className="flex flex-1 gap-2 px-2">
      <CalendarDays color={C.azul} size={22} strokeWidth={1.8} aria-hidden />
      <div>
        <p className="text-[13px]" style={{ color: C.gris }}>{etiqueta}</p>
        <p className="text-sm font-semibold" style={{ color: C.navy }}>{dia(iso)}</p>
        <p className="text-sm font-semibold" style={{ color: C.navy }}>{hora(iso)}</p>
      </div>
    </div>
  )
}

const ESQUINAS = [
  'top-0 left-0 border-t-4 border-l-4 rounded-tl-[14px]',
  'top-0 right-0 border-t-4 border-r-4 rounded-tr-[14px]',
  'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-[14px]',
  'bottom-0 right-0 border-b-4 border-r-4 rounded-br-[14px]',
]

/** Tarjeta del pase (misma composición que `mobile/app/qr/[id].tsx`). */
export function TarjetaPase({ pase }: { pase: PasePublico }) {
  const chip = CHIP[pase.estado] ?? CHIP.expired
  return (
    <article
      data-testid="tarjeta-pase"
      className="w-full max-w-[380px] overflow-hidden rounded-[22px] border"
      style={{ backgroundColor: C.fondo, borderColor: C.borde }}
    >
      <div
        className="flex min-h-12 items-center justify-center gap-2 px-6"
        style={{ background: 'linear-gradient(90deg, #0663D6, #1E88E5, #9FD2FB)' }}
      >
        <Users color="#FFFFFF" size={20} strokeWidth={2} aria-hidden />
        <h1 className="truncate text-xl font-bold text-white">{pase.nombre}</h1>
      </div>
      <div className="pb-4">
        <div className="relative mx-auto mt-4 mb-3 w-fit p-2.5">
          {ESQUINAS.map((c) => (
            <span key={c} className={`absolute size-7 ${c}`} style={{ borderColor: C.azul }} aria-hidden />
          ))}
          <div
            role="img"
            aria-label="Código QR del pase"
            data-testid="qr-svg"
            className="size-[184px] bg-white [&>svg]:size-full"
            dangerouslySetInnerHTML={{ __html: pase.svg }}
          />
        </div>
        <div className="mx-4 mb-3 flex items-stretch">
          <Fecha etiqueta="Desde" iso={pase.desde} />
          <div className="w-px" style={{ backgroundColor: C.borde }} />
          <Fecha etiqueta="Hasta" iso={pase.hasta} />
        </div>
        <div
          className="mx-4 mb-3 flex items-center justify-around rounded-full py-1.5"
          style={{ backgroundColor: C.pildora }}
        >
          <div className="flex items-center gap-1.5">
            <KeyRound color={C.azul} size={18} strokeWidth={1.8} aria-hidden />
            <span className="text-[15px] font-semibold" style={{ color: C.navy }}>{usos(pase.maxUsos)}</span>
          </div>
          <div className="h-5 w-px" style={{ backgroundColor: '#C9D6E6' }} />
          <div className="flex items-center gap-1.5 rounded-full px-3 py-1" style={{ backgroundColor: chip.fondo }}>
            <span className="size-[7px] rounded-full" style={{ backgroundColor: chip.texto }} />
            <span className="text-sm font-semibold" style={{ color: chip.texto }}>
              {ESTADOS[pase.estado] ?? pase.estado}
            </span>
          </div>
        </div>
        <div className="mx-5 flex items-center gap-4">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: C.pildora }}>
            <House color={C.azul} size={20} strokeWidth={1.8} aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-base font-bold uppercase" style={{ color: C.navy }}>{pase.direccion}</p>
            <p className="text-sm" style={{ color: C.gris }}>{pase.fraccionamiento}</p>
          </div>
        </div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/weadmi-logotipo-v2.png" alt="WEADMI" width={120} height={21} className="mx-auto mt-4 h-auto w-[120px]" />
      </div>
    </article>
  )
}

/** Aviso sin detalles (pase no disponible o error). */
export function AvisoPase({ mensaje }: { mensaje: string }) {
  return (
    <div
      className="w-full max-w-[380px] rounded-[22px] border bg-white px-6 py-8 text-center"
      style={{ borderColor: C.borde }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/weadmi-logotipo-v2.png" alt="WEADMI" width={140} height={25} className="mx-auto mb-5 h-auto w-[140px]" />
      <p role="alert" className="text-base font-semibold" style={{ color: C.navy }}>{mensaje}</p>
    </div>
  )
}
