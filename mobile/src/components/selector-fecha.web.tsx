import { CalendarClock } from 'lucide-react-native'
import { StyleSheet, Text, View } from 'react-native'
import { useApariencia, useEstilos, useTema } from '../lib/apariencia'
import { espacio, fuentes, radio, type Paleta } from '../lib/tema'

type Props = { etiqueta: string; valor: Date; onCambio: (d: Date) => void; minimo?: Date; testID?: string }

const dos = (n: number) => String(n).padStart(2, '0')

/** Fecha local en el formato de `<input type="datetime-local">` (`AAAA-MM-DDTHH:MM`). */
export function aLocal(d: Date): string {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`
}

/** Interpreta `AAAA-MM-DDTHH:MM` como hora local; `null` si está vacío o es inválido. */
export function deLocal(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(v)
  if (!m) return null
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0, 0)
  return Number.isNaN(d.getTime()) ? null : d
}

/** Versión web: `<input type="datetime-local">` con el mismo estilo de campo. Respeta `minimo`. */
export function SelectorFecha({ etiqueta, valor, onCambio, minimo, testID }: Props) {
  const colores = useTema()
  const { esquema } = useApariencia()
  const styles = useEstilos(crearEstilos)

  return (
    <View style={styles.bloque}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View style={styles.pildora}>
        <CalendarClock color={colores.primario} size={20} strokeWidth={1.8} />
        <input
          type="datetime-local"
          data-testid={testID}
          aria-label={etiqueta}
          value={aLocal(valor)}
          min={minimo ? aLocal(minimo) : undefined}
          onChange={(e) => {
            const d = deLocal(e.currentTarget.value)
            if (!d) return
            onCambio(minimo && d < minimo ? new Date(minimo) : d)
          }}
          style={{
            flex: 1,
            minWidth: 0,
            border: 'none',
            outline: 'none',
            background: 'transparent',
            fontFamily: fuentes.texto,
            fontSize: 16,
            color: colores.texto,
            colorScheme: esquema === 'claro' ? 'light' : 'dark',
          }}
        />
      </View>
    </View>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    bloque: { gap: espacio.sm },
    etiqueta: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: colores.navy },
    pildora: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espacio.sm + 4,
      borderWidth: 1,
      borderColor: colores.bordeCampo,
      borderRadius: radio.pildora,
      backgroundColor: colores.superficie,
      paddingHorizontal: espacio.md + 2,
      minHeight: 52,
    },
  })
