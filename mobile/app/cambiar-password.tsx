import { Redirect, useRouter } from 'expo-router'
import { LockKeyhole } from 'lucide-react-native'
import { useState } from 'react'
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { BotonPrimario } from '../src/components/boton-primario'
import { Campo } from '../src/components/campo'
import { FondoOndas } from '../src/components/fondo-ondas'
import { Tarjeta } from '../src/components/tarjeta'
import { ApiError, MENSAJE_SIN_CONEXION } from '../src/lib/api'
import { useEstilos } from '../src/lib/apariencia'
import { cambiarPassword as cambiarPasswordApi } from '../src/lib/auth'
import { espacio, fuentes, type Paleta } from '../src/lib/tema'
import { useSesion } from '../src/sesion'

export const MENSAJE_CORTA = 'La contraseña debe tener al menos 8 caracteres'
export const MENSAJE_NO_COINCIDEN = 'Las contraseñas no coinciden'
export const MENSAJE_IGUAL = 'La nueva contraseña debe ser distinta de la temporal'

/** Pantalla obligatoria para cuentas con contraseña temporal; bloquea el resto de la app hasta guardarla. */
export default function CambiarPassword() {
  const { session, yo, cambiarPassword, passwordCambiada, salir } = useSesion()
  const router = useRouter()
  const styles = useEstilos(crearEstilos)
  const [nueva, setNueva] = useState('')
  const [confirmar, setConfirmar] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  if (!session) return <Redirect href="/login" />
  if (!cambiarPassword && yo) return <Redirect href="/" />

  async function guardar() {
    if (enviando) return
    setError(null)
    if (nueva.length < 8) return setError(MENSAJE_CORTA)
    if (nueva !== confirmar) return setError(MENSAJE_NO_COINCIDEN)
    setEnviando(true)
    try {
      await cambiarPasswordApi(nueva)
      await passwordCambiada()
      router.replace('/')
    } catch (e) {
      setError(e instanceof ApiError ? e.mensaje : MENSAJE_SIN_CONEXION)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <SafeAreaView style={styles.pantalla}>
      <FondoOndas />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.contenido} keyboardShouldPersistTaps="handled">
          <Text style={styles.titulo} accessibilityRole="header">
            Crea tu contraseña
          </Text>
          <Text style={styles.intro}>
            Entraste con una contraseña temporal. Crea una propia para empezar a usar la app.
          </Text>
          <Tarjeta style={styles.tarjeta}>
            <Campo
              icono={LockKeyhole}
              etiqueta="Nueva contraseña"
              testID="nueva"
              value={nueva}
              onChangeText={setNueva}
              secureTextEntry
              autoComplete="new-password"
              placeholder="Mínimo 8 caracteres"
            />
            <Campo
              icono={LockKeyhole}
              etiqueta="Confirmar contraseña"
              testID="confirmar"
              value={confirmar}
              onChangeText={setConfirmar}
              secureTextEntry
              autoComplete="new-password"
              placeholder="Repite la contraseña"
              onSubmitEditing={guardar}
            />
            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <BotonPrimario titulo="Guardar contraseña" onPress={guardar} cargando={enviando} testID="guardar" />
          </Tarjeta>
          <Pressable accessibilityRole="button" onPress={salir} hitSlop={8} style={styles.salir}>
            <Text style={styles.salirTexto}>Cerrar sesión</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    pantalla: { flex: 1, backgroundColor: colores.fondo },
    contenido: { flexGrow: 1, justifyContent: 'center', padding: espacio.md, paddingVertical: espacio.xl },
    titulo: { fontFamily: fuentes.tituloFuerte, fontSize: 32, color: colores.navy, marginLeft: espacio.sm },
    intro: {
      fontFamily: fuentes.texto,
      fontSize: 16,
      lineHeight: 23,
      color: colores.secundario,
      marginTop: espacio.sm,
      marginBottom: espacio.lg,
      marginHorizontal: espacio.sm,
    },
    tarjeta: { gap: espacio.md, padding: espacio.lg },
    error: { fontFamily: fuentes.texto, color: colores.error },
    salir: { alignSelf: 'center', marginTop: espacio.lg },
    salirTexto: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: colores.primario },
  })
