import { StyleSheet, Text, View } from 'react-native'
import { useApariencia, useEstilos, useTema } from '../lib/apariencia'
import { espacio, fuentes, radio, type Esquema, type Paleta } from '../lib/tema'

/** Píldora de estatus con punto: ok (verde) o error (rojo). */
export function Insignia({ tipo, texto, testID }: { tipo: 'ok' | 'error'; texto: string; testID?: string }) {
  const colores = useTema()
  const { esquema } = useApariencia()
  const styles = useEstilos(crearEstilos)
  // En claro, un tono medio con texto de color más oscuro (el fondo casi blanco se perdía); en oscuro,
  // el fondo suave del tema.
  const claro = esquema === 'claro'
  const color = claro ? (tipo === 'ok' ? '#15803D' : '#B91C1C') : tipo === 'ok' ? colores.exito : colores.error
  const fondo = claro ? (tipo === 'ok' ? '#CDEFD6' : '#FAD4D4') : tipo === 'ok' ? colores.exitoSuave : colores.errorSuave
  return (
    <View testID={testID} style={[styles.pildora, { backgroundColor: fondo }]}>
      <View style={[styles.punto, { backgroundColor: color }]} />
      <Text style={[styles.texto, { color }]}>{texto}</Text>
    </View>
  )
}

const crearEstilos = (colores: Paleta, esquema: Esquema) =>
  StyleSheet.create({
    pildora: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 6,
      borderRadius: radio.pildora,
      paddingHorizontal: espacio.sm + 4,
      paddingVertical: 6,
    },
    punto: { width: 8, height: 8, borderRadius: 4 },
    texto: { fontFamily: fuentes.textoFuerte, fontSize: 14 },
  })
