import { useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import * as Clipboard from 'expo-clipboard'
import { Check, ChevronLeft, Copy, LockKeyhole, Share2, Smartphone, User, UserPlus } from 'lucide-react-native'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { BotonPrimario } from '../../src/components/boton-primario'
import { Campo } from '../../src/components/campo'
import { Pantalla, Seccion, useEstilosFormulario } from '../../src/components/pantalla'
import { agregarResidente, MENSAJE_CUENTA_CREADA, MENSAJE_CUENTA_VINCULADA } from '../../src/lib/domicilio'
import { useEstilos, useTema } from '../../src/lib/apariencia'
import { compartirTexto } from '../../src/lib/compartir-texto'
import { espacio, fuentes, radio, type Paleta } from '../../src/lib/tema'
import { mensajeDeCarga } from '../../src/lib/use-carga'

/** Resumen para compartir la cuenta recién creada con el nuevo residente. */
export const resumenCuenta = (telefono: string, password: string) =>
  `Teléfono: ${telefono}\nContraseña: ${password}`

export default function AgregarResidente() {
  const estilos = useEstilosFormulario()
  const styles = useEstilos(crearEstilos)
  const colores = useTema()
  const router = useRouter()
  const { domicilio, total, max } = useLocalSearchParams<{ domicilio: string; total?: string; max?: string }>()
  const [nombre, setNombre] = useState('')
  const [telefono, setTelefono] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [exito, setExito] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  // Solo si se creó la cuenta con la contraseña capturada aquí (una cuenta vinculada ya tiene la suya).
  const [resumen, setResumen] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [errorCompartir, setErrorCompartir] = useState<string | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (temporizador.current) clearTimeout(temporizador.current)
  }, [])

  async function enviar() {
    if (enviando) return
    setEnviando(true)
    setError(null)
    try {
      const r = await agregarResidente(Number(domicilio), {
        nombre: nombre.trim(),
        telefono,
        ...(password ? { password } : {}),
      })
      const base = r.cuentaCreada ? MENSAJE_CUENTA_CREADA : MENSAJE_CUENTA_VINCULADA
      // `aviso`: p. ej. el teléfono de acceso no se registró por el tope del domicilio.
      setExito(r.aviso ? `${base}. ${r.aviso}` : base)
      if (r.cuentaCreada && password) setResumen(resumenCuenta(telefono.trim(), password))
    } catch (e) {
      // Errores del servidor tal cual (validación, máximo de residentes, etc.).
      setError(mensajeDeCarga(e))
    } finally {
      setEnviando(false)
    }
  }

  async function compartir() {
    if (!resumen) return
    setErrorCompartir(null)
    try {
      await compartirTexto(resumen)
    } catch {
      setErrorCompartir('No se pudo compartir; usa Copiar y pégalo en WhatsApp')
    }
  }

  async function copiar() {
    if (!resumen) return
    setErrorCompartir(null)
    try {
      await Clipboard.setStringAsync(resumen)
      setCopiado(true)
      if (temporizador.current) clearTimeout(temporizador.current)
      temporizador.current = setTimeout(() => setCopiado(false), 3000)
    } catch {
      setErrorCompartir('No se pudo copiar, intenta de nuevo')
    }
  }

  return (
    <Pantalla titulo="Agregar residente" cabecera={
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()} style={styles.volver}>
          <ChevronLeft color={colores.primario} size={22} />
          <Text style={styles.volverTexto}>Volver</Text>
        </Pressable>
      }>
      {exito ? (
        <Seccion titulo="Listo">
          <Text style={estilos.exito} accessibilityRole="alert">
            {exito}
          </Text>
          {resumen ? (
            <>
              <Text style={styles.ayuda}>Comparte sus datos de acceso con el nuevo residente:</Text>
              <View style={styles.resumen}>
                <Text style={styles.resumenTexto} selectable>
                  {resumen}
                </Text>
              </View>
              {errorCompartir ? (
                <Text style={estilos.error} accessibilityRole="alert">
                  {errorCompartir}
                </Text>
              ) : null}
              <BotonPrimario testID="compartir-cuenta" titulo="Compartir" icono={Share2} onPress={compartir} />
              <Pressable testID="copiar-cuenta" accessibilityRole="button" onPress={copiar} style={styles.accion}>
                {copiado ? <Check color={colores.primario} size={20} /> : <Copy color={colores.primario} size={20} />}
                <Text style={styles.accionTexto} accessibilityLiveRegion="polite">
                  {copiado ? 'Copiado' : 'Copiar'}
                </Text>
              </Pressable>
            </>
          ) : null}
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.accion}>
            <Text style={styles.accionTexto}>Volver al domicilio</Text>
          </Pressable>
        </Seccion>
      ) : (
        <Seccion titulo="Datos del residente" icono={UserPlus}>
          {total && max ? <Text style={styles.conteo}>{`${total} de ${max} residentes`}</Text> : null}
          <Campo testID="nombre" icono={User} etiqueta="Nombre" value={nombre} onChangeText={setNombre} autoCapitalize="words" />
          <Campo
            testID="telefono"
            icono={Smartphone}
            etiqueta="Teléfono"
            value={telefono}
            onChangeText={setTelefono}
            keyboardType="phone-pad"
            placeholder="10 dígitos"
          />
          <Campo
            testID="password"
            icono={LockKeyhole}
            etiqueta="Contraseña (solo si el teléfono aún no tiene cuenta)"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Mínimo 8 caracteres"
          />
          {error ? (
            <Text style={estilos.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <BotonPrimario
            testID="agregar"
            titulo={enviando ? 'Agregando…' : 'Agregar residente'}
            onPress={enviar}
            deshabilitado={enviando || !nombre.trim() || !telefono.trim()}
          />
        </Seccion>
      )}
    </Pantalla>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    volver: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    volverTexto: { fontFamily: fuentes.textoFuerte, fontSize: 17, color: colores.primario },
    conteo: { fontFamily: fuentes.texto, fontSize: 14, color: colores.secundario },
    ayuda: { fontFamily: fuentes.texto, fontSize: 15, color: colores.secundario },
    resumen: { borderRadius: radio.md, padding: espacio.md, backgroundColor: colores.fondo },
    resumenTexto: { fontFamily: fuentes.textoFuerte, fontSize: 17, lineHeight: 26, color: colores.texto },
    accion: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12 },
    accionTexto: { fontFamily: fuentes.textoFuerte, fontSize: 16, color: colores.primario },
  })
