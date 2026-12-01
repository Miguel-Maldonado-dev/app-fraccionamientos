import { StyleSheet, View } from 'react-native'
import { useTema } from '../lib/apariencia'

/** Fondo liso de la pantalla (color `fondo` del tema). Va detrás del contenido. */
export function FondoOndas() {
  const colores = useTema()
  return <View style={[StyleSheet.absoluteFill, { backgroundColor: colores.fondo }]} pointerEvents="none" testID="fondo-ondas" />
}
