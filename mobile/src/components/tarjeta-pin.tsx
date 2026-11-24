import { Eye, EyeOff, LockKeyhole } from 'lucide-react-native'
import { useState } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native'
import { useEstilos, useTema } from '../lib/apariencia'
import { MENSAJE_PIN_NO_DISPONIBLE, useGenerarPin } from '../lib/pin'
import { espacio, fuentes, radio, type Esquema, type Paleta } from '../lib/tema'
import { IconoSeccion } from './icono-seccion'
import { Tarjeta } from './tarjeta'

type Props = {
  pin: string | null
  /** El residente es principal y puede generar el PIN (estado `puede_generar_pin`). */
  puedeGenerar?: boolean
  /** false ⇒ el domicilio no está sincronizado con access-core (estado `pin_disponible`). */
  disponible?: boolean
  domicilioId?: number
  /** Tras generar el PIN (p. ej. recargar el estado). */
  alGenerar?: () => void
}

export function TarjetaPin({ pin: pinServidor, puedeGenerar = false, disponible = true, domicilioId, alGenerar }: Props) {
  const colores = useTema()
  const styles = useEstilos(crearEstilos)
  const [visible, setVisible] = useState(false)
  const gen = useGenerarPin(domicilioId, () => {
    setVisible(true)
    alGenerar?.()
}, () => alGenerar?.())
  const pin = pinServidor ?? gen.pin
  return (
    <Tarjeta style={styles.tarjeta}>
      <IconoSeccion icono={LockKeyhole} />
      <View style={styles.divisor} />
      <View style={{ flex: 1 }}>
        <Text style={styles.etiqueta}>PIN de acceso</Text>
        {pin === null && puedeGenerar ? (
          <>
            <Pressable
              testID="generar-pin"
              accessibilityRole="button"
              accessibilityLabel="Generar mi PIN"
              accessibilityState={{ disabled: gen.generando, busy: gen.generando }}
              disabled={gen.generando}
              onPress={gen.generar}
              style={({ pressed }) => [styles.boton, { opacity: pressed ? 0.85 : 1 }]}
            >
              {gen.generando ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.botonTexto}>Generar mi PIN</Text>
              )}
            </Pressable>
            {gen.error && <Text style={styles.error}>{gen.error}</Text>}
          </>
        ) : pin === null && !disponible ? (
          <Text style={styles.aviso}>{MENSAJE_PIN_NO_DISPONIBLE}</Text>
        ) : (
          <View style={styles.fila}>
            <Text style={styles.pin} testID="pin">
              {pin === null ? 'Sin PIN' : visible ? pin : '••••'}
            </Text>
            {pin !== null && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={visible ? 'Ocultar PIN' : 'Mostrar PIN'}
                hitSlop={12}
                onPress={() => setVisible((v) => !v)}
              >
                {visible ? <EyeOff color={colores.secundario} size={22} /> : <Eye color={colores.secundario} size={22} />}
              </Pressable>
            )}
          </View>
        )}
      </View>
    </Tarjeta>
  )
}

const crearEstilos = (colores: Paleta, esquema: Esquema) =>
  StyleSheet.create({
    tarjeta: { flexDirection: 'row', alignItems: 'center', gap: espacio.md },
    divisor: { width: 1, alignSelf: 'stretch', backgroundColor: colores.borde },
    etiqueta: { fontFamily: fuentes.texto, fontSize: 14, color: colores.secundario },
    fila: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, marginTop: espacio.xs },
    pin: { fontFamily: fuentes.tituloFuerte, fontSize: 22, color: colores.texto, letterSpacing: 4 },
    boton: {
      alignSelf: 'flex-start',
      marginTop: espacio.sm,
      minHeight: 40,
      minWidth: 150,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: espacio.md,
      borderRadius: radio.pildora,
      backgroundColor: colores.primario,
    },
    botonTexto: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: '#FFFFFF' },
    aviso: { fontFamily: fuentes.texto, fontSize: 14, color: colores.texto, marginTop: espacio.xs },
    error: { fontFamily: fuentes.texto, fontSize: 13, color: colores.error, marginTop: espacio.xs },
  })
