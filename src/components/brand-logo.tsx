import Image from 'next/image'

const LOGOTIPO = { src: '/brand/weadmi-logotipo-v2.png', w: 1200, h: 210 }

/** Logo oficial de WEADMI: solo los PNG de la marca, con su proporción (logotipo 1200:210, isotipo 1:1). */
export function BrandLogo({
  variant = 'logotipo',
  width,
  subtitulo,
  preload,
  adaptarTema = false,
}: {
  variant?: 'logotipo' | 'isotipo'
  width: number
  /** Nombre del fraccionamiento, bajo el logotipo. */
  subtitulo?: string
  preload?: boolean
  /** En tema oscuro usa el logotipo de letras blancas (fondos que cambian con el tema). */
  adaptarTema?: boolean
}) {
  const isotipo = variant === 'isotipo'
  const height = isotipo ? width : Math.round((width * LOGOTIPO.h) / LOGOTIPO.w)
  const conVersionOscura = adaptarTema && !isotipo
  const image = (
    <>
      <Image
        src={isotipo ? '/brand/weadmi-isotipo-v2.png' : LOGOTIPO.src}
        alt="WEADMI"
        width={width}
        height={height}
        preload={preload}
        className={conVersionOscura ? 'shrink-0 dark:hidden' : 'shrink-0'}
      />
      {conVersionOscura && (
        <Image
          src="/brand/weadmi-logotipo-blanco-v2.png"
          alt=""
          aria-hidden="true"
          width={width}
          height={height}
          className="hidden shrink-0 dark:block"
        />
      )}
    </>
  )
  if (!subtitulo) return image
  return (
    <div className="flex min-w-0 flex-col gap-1">
      {image}
      <span className="truncate text-[13px] font-medium leading-tight text-secondary-foreground">{subtitulo}</span>
    </div>
  )
}
