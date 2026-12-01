import DateTimePicker, { DateTimePickerAndroid, type DateTimePickerEvent } from '@react-native-community/datetimepicker'
import { CalendarClock } from 'lucide-react-native'
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import { useApariencia, useEstilos, useTema } from '../lib/apariencia'
import { fechaHora } from '../lib/qr'
import { espacio, fuentes, radio, type Paleta } from '../lib/tema'

type Props = { etiqueta: string; valor: Date; onCambio: (d: Date) => void; minimo?: Date; testID?: string }

/** Fecha y hora con selector nativo: iOS `datetime` compacto; Android abre fecha y luego hora. */
export function SelectorFecha({ etiqueta, valor, onCambio, minimo, testID }: Props) {
  const colores = useTema()
  const { esquema } = useApariencia()
  const styles = useEstilos(crearEstilos)

  function abrirAndroid() {
    DateTimePickerAndroid.open({
      value: valor,
      mode: 'date',
      minimumDate: minimo,
      onChange: (e: DateTimePickerEvent, fecha?: Date) => {
        if (e.type !== 'set' || !fecha) return
        DateTimePickerAndroid.open({
          value: fecha,
          mode: 'time',
          is24Hour: false,
          onChange: (e2: DateTimePickerEvent, hora?: Date) => {
            if (e2.type !== 'set' || !hora) return
            const d = new Date(fecha)
            d.setHours(hora.getHours(), hora.getMinutes(), 0, 0)
            onCambio(d)
          },
        })
      },
    })
  }

  return (
    <View style={styles.bloque}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      {Platform.OS === 'ios' ? (
        // iOS: solo los botones nativos de fecha y hora; repetir la fecha como texto sobraba.
        <View style={styles.fila}>
          <DateTimePicker
            testID={testID}
            value={valor}
            mode="datetime"
            display="compact"
            minimumDate={minimo}
            locale="es-MX"
            themeVariant={esquema === 'claro' ? 'light' : 'dark'}
            onChange={(_e, d) => d && onCambio(d)}
          />
        </View>
      ) : (
        <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={etiqueta} onPress={abrirAndroid} style={styles.pildora}>
          <CalendarClock color={colores.primario} size={20} strokeWidth={1.8} />
          <Text style={styles.valor} testID={testID ? `${testID}-texto` : undefined}>
            {fechaHora(valor)}
          </Text>
        </Pressable>
      )}
    </View>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    bloque: { gap: espacio.sm },
    etiqueta: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: colores.navy },
    fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start' },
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
    valor: { flex: 1, fontFamily: fuentes.texto, fontSize: 16, color: colores.texto },
  })
