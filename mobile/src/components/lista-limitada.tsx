import { useState, type ReactNode } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { useEstilos } from '../lib/apariencia'
import { espacio, fuentes, type Paleta } from '../lib/tema'

export const LIMITE_LISTA = 4

/**
 * Muestra los primeros `limite` elementos (las listas ya vienen de lo más reciente a lo más antiguo)
 * y un "Ver más (N)" para desplegar el resto; desplegada, "Ver menos" la vuelve a recortar.
 */
export function ListaLimitada<T>({
  items,
  render,
  limite = LIMITE_LISTA,
  testID,
}: {
  items: readonly T[]
  render: (item: T) => ReactNode
  limite?: number
  testID?: string
}) {
  const styles = useEstilos(crearEstilos)
  const [completa, setCompleta] = useState(false)
  const restantes = items.length - limite
  const visibles = completa || restantes <= 0 ? items : items.slice(0, limite)
  return (
    <>
      {visibles.map(render)}
      {restantes > 0 ? (
        <Pressable
          accessibilityRole="button"
          testID={testID ? `${testID}-ver-mas` : undefined}
          hitSlop={8}
          onPress={() => setCompleta((v) => !v)}
          style={styles.boton}
        >
          <Text style={styles.texto}>{completa ? 'Ver menos' : `Ver más (${restantes})`}</Text>
        </Pressable>
      ) : null}
    </>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    boton: { alignSelf: 'center', paddingVertical: espacio.sm },
    texto: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: colores.primario },
  })
