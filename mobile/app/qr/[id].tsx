import { useLocalSearchParams, useRouter } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import { LinearGradient } from 'expo-linear-gradient'
import { CalendarDays, Check, ChevronLeft, House, KeyRound, Link, Share2, Trash2, Users } from 'lucide-react-native'
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native'
import QRCode from 'react-native-qrcode-svg'
import { BotonPrimario } from '../../src/components/boton-primario'
import { Pantalla, useEstilosFormulario } from '../../src/components/pantalla'
import { useEstilos, useTema } from '../../src/lib/apariencia'
import { compartirPase } from '../../src/lib/compartir-pase'
import { cargarQr, enlaceQr, fechaHora, mensajeQr, revocarQr, usos } from '../../src/lib/qr'
import { espacio, fuentes, type Paleta } from '../../src/lib/tema'
import { useCarga } from '../../src/lib/use-carga'
import { useDomicilio } from '../../src/sesion'

const ESTADOS = { active: 'Activo', pending: 'Pendiente', expired: 'Vencido' } as const
const LOGO = require('../../assets/logotipo-weadmi.png')

/*
 * Colores fijos (no del tema): la tarjeta se comparte como imagen y debe verse igual
 * aunque la app esté en modo oscuro, con buen contraste para el lector de QR.
 */
const C = {
  navy: '#0B1F49',
  gris: '#5B6B82',
  azul: '#1E88E5',
  borde: '#E3EAF3',
  fondo: '#F4F8FD',
  pildora: '#EAF3FD',
}
const CHIP: Record<string, { fondo: string; texto: string }> = {
  // Misma intensidad que la etiqueta "Activo" de Inicio: fondo medio y letras más oscuras.
  active: { fondo: '#CDEFD6', texto: '#15803D' },
  pending: { fondo: '#FCE3B4', texto: '#9A5200' },
  expired: { fondo: '#DCE2EA', texto: '#475569' },
}

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })

function Fecha({ etiqueta, iso }: { etiqueta: string; iso: string }) {
  return (
    <View style={s.fecha}>
      <CalendarDays color={C.azul} size={22} strokeWidth={1.8} />
      <View>
        <Text style={s.fechaEtiqueta}>{etiqueta}</Text>
        <Text style={s.fechaValor}>{dia(iso)}</Text>
        <Text style={s.fechaValor}>{hora(iso)}</Text>
      </View>
    </View>
  )
}

/** Esquinas del marco del QR. */
function Esquinas() {
  return (
    <>
      <View style={[s.esquina, { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 }]} />
      <View style={[s.esquina, { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 }]} />
      <View style={[s.esquina, { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 }]} />
      <View style={[s.esquina, { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 }]} />
    </>
  )
}

/** Pase QR: código grande sobre tarjeta blanca (legible también en modo oscuro), compartir y revocar. */
export default function PaseQr() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const { domicilio } = useDomicilio()
  const router = useRouter()
  const styles = useEstilos(crearEstilos)
  const estilos = useEstilosFormulario()
  const colores = useTema()
  const tarjeta = useRef<ComponentRef<typeof View>>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState(false)
  // Qué acción está en curso: cada botón muestra su propio indicador.
  const [accion, setAccion] = useState<'compartir' | 'copiar' | null>(null)
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => void (temporizador.current && clearTimeout(temporizador.current)), [])
  const domId = domicilio?.id ?? null
  const cargar = useCallback(() => cargarQr(domId as number), [domId])
  const { datos, error: errorCarga, cargando, refrescar, refrescando } = useCarga(domId === null ? null : cargar)
  const pase = datos?.pases.find((p) => p.id === id) ?? null

  async function compartir() {
    if (!pase || ocupado) return
    setError(null)
    setOcupado(true)
    setAccion('compartir')
    try {
      await compartirPase(tarjeta, {
        titulo: `Pase para ${pase.label}, válido del ${fechaHora(pase.valid_from)} al ${fechaHora(pase.valid_until)}`,
        nombre: `pase-${pase.id}.png`,
        obtenerEnlace: async () => (await enlaceQr(domId as number, pase.id)).url,
      })
    } catch {
      setError('No se pudo compartir el pase, intenta de nuevo')
    } finally {
      setOcupado(false)
      setAccion(null)
    }
  }

  async function copiarEnlace() {
    if (!pase || !domicilio || ocupado) return
    setError(null)
    setCopiado(false)
    setOcupado(true)
    setAccion('copiar')
    try {
      const { url } = await enlaceQr(domicilio.id, pase.id)
      await Clipboard.setStringAsync(url)
      setCopiado(true)
      if (temporizador.current) clearTimeout(temporizador.current)
      temporizador.current = setTimeout(() => setCopiado(false), 3000)
    } catch (e) {
      setError(mensajeQr(e))
    } finally {
      setOcupado(false)
      setAccion(null)
    }
  }

  function revocar() {
    if (!pase || !domicilio || ocupado) return
    Alert.alert('Revocar pase', `El pase de ${pase.label} dejará de funcionar.`, [
      { text: 'Cancelar', style: 'cancel' },
      {
        text: 'Revocar',
        style: 'destructive',
        onPress: async () => {
          setError(null)
          setOcupado(true)
          try {
            await revocarQr(domicilio.id, pase.id)
            router.back()
          } catch (e) {
            setError(mensajeQr(e))
            setOcupado(false)
          }
        },
      },
    ])
  }

  return (
    <Pantalla
      titulo="Pase"
      cabecera={
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.back()} style={styles.volver}>
          <ChevronLeft color={colores.primario} size={22} />
          <Text style={styles.volverTexto}>Volver</Text>
        </Pressable>
      }
      cargando={cargando}
      error={errorCarga ?? (datos && !pase ? 'El pase ya no existe' : null)}
      onRefrescar={refrescar}
      refrescando={refrescando}
    >
      {pase && domicilio && (
        <>
          <View ref={tarjeta} collapsable={false} style={s.tarjeta} testID="tarjeta-pase">
            <LinearGradient colors={['#0663D6', '#1E88E5', '#9FD2FB']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={s.banda}>
                <Users color="#FFFFFF" size={20} strokeWidth={2} />
                <Text style={s.bandaTexto} numberOfLines={1}>
                  {pase.label}
                </Text>
            </LinearGradient>
            <View style={s.cuerpo}>
              <View style={s.marco}>
                <Esquinas />
                <QRCode value={String(pase.code)} size={164} color="#000000" backgroundColor="#FFFFFF" quietZone={8} />
              </View>
              <View style={s.fechas}>
                <Fecha etiqueta="Desde" iso={pase.valid_from} />
                <View style={s.divisor} />
                <Fecha etiqueta="Hasta" iso={pase.valid_until} />
              </View>
              <View style={s.pildora}>
                <View style={s.usos}>
                  <KeyRound color={C.azul} size={18} strokeWidth={1.8} />
                  <Text style={s.usosTexto}>{usos(pase.max_uses)}</Text>
                </View>
                <View style={s.divisorCorto} />
                <View style={[s.chip, { backgroundColor: (CHIP[pase.status] ?? CHIP.expired).fondo }]}>
                  <View style={[s.punto, { backgroundColor: (CHIP[pase.status] ?? CHIP.expired).texto }]} />
                  <Text style={[s.chipTexto, { color: (CHIP[pase.status] ?? CHIP.expired).texto }]}>
                    {ESTADOS[pase.status] ?? pase.status}
                  </Text>
                </View>
              </View>
              <View style={s.domicilio}>
                <View style={s.casa}>
                  <House color={C.azul} size={20} strokeWidth={1.8} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.direccion}>{domicilio.direccion}</Text>
                  <Text style={s.fracc}>{domicilio.fraccionamiento}</Text>
                </View>
              </View>
              <Image source={LOGO} style={s.logo} resizeMode="contain" accessibilityLabel="WEADMI" />
            </View>
          </View>
          {error ? (
            <Text style={estilos.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          <BotonPrimario testID="compartir" titulo="Compartir" icono={Share2} cargando={accion === 'compartir'} onPress={compartir} />
          {pase.status !== 'expired' && (
            <Pressable testID="copiar-enlace" accessibilityRole="button" onPress={copiarEnlace} disabled={ocupado} style={styles.revocar}>
              {accion === 'copiar' ? (
                <ActivityIndicator testID="copiar-cargando" color={colores.primario} />
              ) : copiado ? (
                <>
                  <Check color={colores.primario} size={20} />
                  <Text style={[styles.revocarTexto, { color: colores.primario }]} accessibilityLiveRegion="polite">
                    Enlace copiado
                  </Text>
                </>
              ) : (
                <>
                  <Link color={colores.primario} size={20} />
                  <Text style={[styles.revocarTexto, { color: colores.primario }]}>Copiar enlace</Text>
                </>
              )}
            </Pressable>
          )}
          {pase.status !== 'expired' && (
            <Pressable testID="revocar" accessibilityRole="button" onPress={revocar} disabled={ocupado} style={styles.revocar}>
              <Trash2 color={colores.error} size={20} />
              <Text style={[styles.revocarTexto, { color: colores.error }]}>Revocar</Text>
            </Pressable>
          )}
        </>
      )}
    </Pantalla>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    volver: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    volverTexto: { fontFamily: fuentes.textoFuerte, fontSize: 17, color: colores.primario },
    revocar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: espacio.sm, minHeight: 48 },
    revocarTexto: { fontFamily: fuentes.textoFuerte, fontSize: 16 },
  })

const s = StyleSheet.create({
  tarjeta: { backgroundColor: C.fondo, borderRadius: 22, borderWidth: 1, borderColor: C.borde, overflow: 'hidden' },
  logo: { width: 120, height: 28, alignSelf: 'center', marginTop: espacio.md },
  cuerpo: { paddingBottom: espacio.md },
  banda: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: espacio.sm,
    minHeight: 48,
    paddingHorizontal: espacio.lg,
  },
  bandaTexto: { fontFamily: fuentes.tituloFuerte, fontSize: 20, color: '#FFFFFF', flexShrink: 1 },
  marco: { alignSelf: 'center', padding: 10, marginTop: espacio.md, marginBottom: espacio.sm + 4 },
  esquina: { position: 'absolute', width: 28, height: 28, borderColor: C.azul },
  fechas: { flexDirection: 'row', alignItems: 'stretch', marginHorizontal: espacio.md, marginBottom: espacio.sm + 4 },
  fecha: { flex: 1, flexDirection: 'row', gap: espacio.sm, paddingHorizontal: espacio.sm },
  fechaEtiqueta: { fontFamily: fuentes.texto, fontSize: 13, color: C.gris },
  fechaValor: { fontFamily: fuentes.textoFuerte, fontSize: 14, color: C.navy },
  divisor: { width: 1, backgroundColor: C.borde },
  pildora: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: C.pildora,
    borderRadius: 999,
    marginHorizontal: espacio.md,
    paddingVertical: 6,
    marginBottom: espacio.sm + 4,
  },
  usos: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  usosTexto: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: C.navy },
  divisorCorto: { width: 1, height: 20, backgroundColor: '#C9D6E6' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  punto: { width: 7, height: 7, borderRadius: 4 },
  chipTexto: { fontFamily: fuentes.textoFuerte, fontSize: 14 },
  domicilio: { flexDirection: 'row', alignItems: 'center', gap: espacio.md, marginHorizontal: espacio.md + 4 },
  casa: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.pildora, alignItems: 'center', justifyContent: 'center' },
  direccion: { fontFamily: fuentes.tituloFuerte, fontSize: 16, color: C.navy, textTransform: 'uppercase' },
  fracc: { fontFamily: fuentes.texto, fontSize: 14, color: C.gris },
})
