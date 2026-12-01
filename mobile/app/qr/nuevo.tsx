import { useRouter } from 'expo-router'
import { ChevronLeft, Hash, QrCode, Tag } from 'lucide-react-native'
import { useRef, useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'
import { BotonPrimario } from '../../src/components/boton-primario'
import { Campo } from '../../src/components/campo'
import { SelectorFecha } from '../../src/components/selector-fecha'
import { Pantalla, Seccion, useEstilosFormulario } from '../../src/components/pantalla'
import { useEstilos, useTema } from '../../src/lib/apariencia'
import { crearQr, mensajeQr, validarPase } from '../../src/lib/qr'
import { uuid } from '../../src/lib/uuid'
import { fuentes, type Paleta } from '../../src/lib/tema'
import { useDomicilio } from '../../src/sesion'

function finDelDia(d: Date): Date {
  const f = new Date(d)
  f.setHours(23, 59, 0, 0)
  return f
}

/** Modal "Nuevo pase": nombre, vigencia (hora local) y usos. */
export default function NuevoPase() {
  const estilos = useEstilosFormulario()
  const styles = useEstilos(crearEstilos)
  const colores = useTema()
  const router = useRouter()
  const { domicilio } = useDomicilio()
  const [ahora] = useState(() => new Date())
  const [nombre, setNombre] = useState('')
  const [desde, setDesde] = useState(ahora)
  const [hasta, setHasta] = useState(() => finDelDia(ahora))
  const [usos, setUsos] = useState('1')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // Candado inmediato: un segundo toque antes del re-render no envía otra vez.
  const enCurso = useRef(false)
  // Una llave por formulario: los reintentos no crean pases duplicados.
  const [llave] = useState(() => uuid())

  async function enviar() {
    if (enCurso.current || !domicilio) return
    const r = validarPase({ nombre, desde, hasta, usos })
    if ('error' in r) {
      setError(r.error)
      return
    }
    enCurso.current = true
    setEnviando(true)
    setError(null)
    try {
      const pase = await crearQr(domicilio.id, r.datos, llave)
      // Cierra el modal y abre el pase como pantalla normal (no hereda la presentación modal).
      router.back()
      router.push({ pathname: '/qr/[id]', params: { id: pase.id } })
    } catch (e) {
      // Mensaje del servidor (incluido el 503 de access-core); red: genérico.
      setError(mensajeQr(e))
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <Pantalla
      titulo="Nuevo pase"
      cabecera={
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()} style={styles.volver}>
          <ChevronLeft color={colores.primario} size={22} />
          <Text style={styles.volverTexto}>Cancelar</Text>
        </Pressable>
      }
    >
      <Seccion titulo="Datos del pase" icono={QrCode}>
        <Campo testID="nombre" icono={Tag} etiqueta="Nombre o descripción" value={nombre} onChangeText={setNombre} maxLength={60} />
        <SelectorFecha testID="desde" etiqueta="Desde" valor={desde} onCambio={setDesde} />
        <SelectorFecha testID="hasta" etiqueta="Hasta" valor={hasta} onCambio={setHasta} minimo={new Date()} />
        <Campo testID="usos" icono={Hash} etiqueta="Usos (1 a 5)" value={usos} onChangeText={setUsos} keyboardType="number-pad" />
        {error ? (
          <Text style={estilos.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        <BotonPrimario testID="crear" titulo="Crear pase" cargando={enviando} onPress={enviar} />
      </Seccion>
    </Pantalla>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    volver: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    volverTexto: { fontFamily: fuentes.textoFuerte, fontSize: 17, color: colores.primario },
  })
