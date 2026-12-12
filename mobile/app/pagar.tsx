import * as Clipboard from 'expo-clipboard'
import { useLocalSearchParams, useRouter } from 'expo-router'
import { Check, ChevronLeft, CreditCard } from 'lucide-react-native'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { abrirPago, guardarPagoEnCurso, retornoPago, tomarPagoEnCurso } from '../src/lib/abrir-pago'
import { BotonPrimario } from '../src/components/boton-primario'
import { Enlace, Fila, Pantalla, Seccion, Vacio, useEstilosFormulario } from '../src/components/pantalla'
import { useEstilos, useTema } from '../src/lib/apariencia'
import {
  AVISO_COMISION,
  CONFIRMACION_TARDIA,
  CONFIRMANDO,
  ESPERA_CONFIRMACION_MS,
  ETIQUETA_COMISION,
  NO_CONFIRMADO,
  PAGO_REGISTRADO,
  REINTENTOS_CONFIRMACION,
  cargarOpciones,
  cargarPagosDeCuotas,
  cobroDe,
  cobroDeSesion,
  crearSesionPago,
  seleccionInicial,
  pagadas,
  pagadasEnLinea,
  pesos,
  totalCambio,
  type Cobro,
  type OpcionesPago,
  type PagoRegistrado,
} from '../src/lib/pagos-en-linea'
import { mensajeDeCarga, useCarga } from '../src/lib/use-carga'
import { espacio, fuentes, radio, type Paleta } from '../src/lib/tema'
import { useDomicilio } from '../src/sesion'

type Confirmacion = 'confirmando' | 'registrado' | 'no_confirmado' | 'tardia' | null

const claveDe = (ids: ReadonlySet<number>) => [...ids].sort((a, b) => a - b).join(',')

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** "Pagar en línea": elige cuotas, abre Stripe Checkout y confirma el pago al volver. */
export default function Pagar() {
  const router = useRouter()
  const colores = useTema()
  const styles = useEstilos(crearEstilos)
  const estilos = useEstilosFormulario()
  const { retorno } = useLocalSearchParams<{ retorno?: string }>()
  const { domicilio } = useDomicilio()
  const domicilioId = domicilio?.id ?? null
  const cargar = useCallback(() => cargarOpciones(domicilioId as number), [domicilioId])
  const { datos, error: errorCarga, cargando, refrescar, refrescando, recargar } = useCarga<OpcionesPago>(
    domicilioId === null ? null : cargar,
  )
  const [elegidas, setElegidas] = useState<Set<number>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [enviando, setEnviando] = useState<'pagar' | 'copiar' | null>(null)
  const [confirmacion, setConfirmacion] = useState<Confirmacion>(null)
  const [registrados, setRegistrados] = useState<PagoRegistrado[]>([])
  // Montos que devolvió el servidor cuando no coincidieron con los mostrados (se descartan al cambiar la selección).
  const [cobroServidor, setCobroServidor] = useState<{ clave: string; cobro: Cobro } | null>(null)
  const enCurso = useRef(false)
  const confirmando = useRef(false)
  const ultimas = useRef<number[]>([])
  const montada = useRef(true)
  useEffect(() => () => void (montada.current = false), [])

  // Por omisión: las cuotas del pago iniciado (para retomarlo) o todas las pendientes; al recargar se
  // quitan las que ya no se pueden pagar.
  const inicializadas = useRef(false)
  useEffect(() => {
    if (!datos) return
    const ids = seleccionInicial(datos)
    const disponibles = datos.cuotas.map((c) => c.id)
    if (inicializadas.current) setElegidas((prev) => new Set(disponibles.filter((id) => prev.has(id))))
    else setElegidas(new Set(ids))
    inicializadas.current = true
  }, [datos])

  /** Recarga hasta que las cuotas pagadas desaparezcan de las opciones (1 + 5 reintentos cada 3 s). */
  const confirmar = useCallback(
    async (ids: number[]) => {
      if (confirmando.current || domicilioId === null) return
      confirmando.current = true
      setConfirmacion('confirmando')
      try {
        for (let i = 0; i <= REINTENTOS_CONFIRMACION; i++) {
          if (i > 0) await esperar(ESPERA_CONFIRMACION_MS)
          if (!montada.current) return
          try {
            const o = await cargarOpciones(domicilioId)
            const pendientes = ids.length ? ids : o.cuotas.filter((c) => c.en_proceso).map((c) => c.id)
            if (ids.length && pagadas(o, pendientes)) {
              const p = await cargarPagosDeCuotas(domicilioId, ids).catch(() => null)
              if (p === null) continue
              // La cuota pudo salir por otro pago o por cancelación: solo se confirma el pago en línea.
              const enLinea = pagadasEnLinea(p, ids)
              if (montada.current) {
                setRegistrados(enLinea ? p : [])
                setConfirmacion(enLinea ? 'registrado' : 'no_confirmado')
              }
              return
            }
            if (!ids.length && !pendientes.length) {
              if (montada.current) setConfirmacion(null)
              return
            }
          } catch {
            // red: se reintenta
          }
        }
        if (montada.current) setConfirmacion('tardia')
      } finally {
        confirmando.current = false
        if (montada.current) await recargar()
      }
    },
    [domicilioId, recargar],
  )

  // Llegada por el deep link weadmi://pagos (vía /pagos). En la PWA la página se recargó: las cuotas
  // del pago vienen de lo guardado antes de ir a Stripe.
  useEffect(() => {
    if (!retorno) return
    const guardadas = tomarPagoEnCurso()
    if (guardadas.length) ultimas.current = guardadas
    confirmar(ultimas.current)
  }, [retorno, confirmar])

  /** Al volver de Stripe (página recargada) no hay historial: "Volver" lleva al domicilio. */
  const volver = useCallback(() => {
    if (router.canGoBack()) router.back()
    else router.replace('/domicilio')
  }, [router])

  // Tras un retorno sin nada que mostrar ni que pagar, lleva al domicilio (cuotas y recibos).
  useEffect(() => {
    if (retorno && datos && datos.cuotas.length === 0 && confirmacion === null && !confirmando.current) {
      router.replace('/domicilio')
    }
  }, [retorno, datos, confirmacion, router])

  async function sesion(modo: 'pagar' | 'copiar') {
    if (enCurso.current || domicilioId === null || elegidas.size === 0) return
    enCurso.current = true
    setEnviando(modo)
    setError(null)
    setAviso(null)
    const ids = [...elegidas]
    const mostrado = cobro
    try {
      // Al pagar, la página de éxito redirige a esta dirección (weadmi://pagos en la app instalada,
      // exp://…/--/pagos en Expo Go, <origen>/pagos?retorno=1 en la PWA). Un enlace copiado lo paga
      // otra persona: sin regreso a esta app.
      const retorno = modo === 'pagar' ? retornoPago() : undefined
      const respuesta = await crearSesionPago(domicilioId, ids, retorno)
      const { url } = respuesta
      const real = cobroDeSesion(respuesta)
      if (mostrado && real.total !== mostrado.total) {
        // No se abre el pago: primero se muestra el total que se va a cobrar.
        setCobroServidor({ clave: claveDe(elegidas), cobro: real })
        setError(totalCambio(real.total))
        return
      }
      ultimas.current = ids
      if (modo === 'pagar') guardarPagoEnCurso(ids)
      if (modo === 'copiar') {
        await Clipboard.setStringAsync(url)
        setAviso('Enlace copiado')
      } else {
        setEnviando(null)
        // En web la pestaña se va a Stripe y la confirmación llega por /pagos al volver.
        if (await abrirPago(url, retorno!)) await confirmar(ids)
      }
    } catch (e) {
      setError(mensajeDeCarga(e))
      recargar()
    } finally {
      enCurso.current = false
      if (montada.current) setEnviando(null)
    }
  }

  const alternar = (id: number) =>
    setElegidas((prev) => {
      const s = new Set(prev)
      if (s.has(id)) s.delete(id)
      else s.add(id)
      return s
    })

  const cobro =
    cobroServidor && cobroServidor.clave === claveDe(elegidas)
      ? cobroServidor.cobro
      : datos
        ? cobroDe(datos, elegidas)
        : null
  const ocupado = enviando !== null || confirmacion === 'confirmando'

  return (
    <Pantalla
      titulo="Pagar en línea"
      cargando={cargando}
      error={errorCarga}
      onRefrescar={refrescar}
      refrescando={refrescando}
      cabecera={
        <Pressable accessibilityRole="button" hitSlop={8} onPress={volver} style={styles.volver}>
          <ChevronLeft color={colores.primario} size={22} />
          <Text style={styles.volverTexto}>Volver</Text>
        </Pressable>
      }
    >
      {confirmacion && (
        <View style={styles.confirmacion} testID="confirmacion" accessibilityRole="alert">
          <Text style={styles.confirmacionTexto}>
            {confirmacion === 'registrado'
              ? PAGO_REGISTRADO
              : confirmacion === 'no_confirmado'
                ? NO_CONFIRMADO
                : confirmacion === 'tardia'
                  ? CONFIRMACION_TARDIA
                  : CONFIRMANDO}
          </Text>
          {confirmacion === 'registrado' &&
            registrados.map((p) => (
              <Fila
                key={p.id}
                principal={p.concepto ?? 'Pago'}
                secundario={p.importe != null ? pesos(Math.round(p.importe * 100)) : null}
                derecha={
                  p.tiene_recibo ? (
                    <Enlace texto="Ver recibo" etiqueta={`Ver recibo ${p.id}`} onPress={() => router.push(`/recibo/${p.id}`)} />
                  ) : null
                }
              />
            ))}
          {confirmacion !== 'confirmando' && (
            <Enlace texto="Ir a mi domicilio" etiqueta="Ir a mi domicilio" onPress={() => router.replace('/domicilio')} />
          )}
        </View>
      )}
      {datos && (
        <Seccion titulo="Cuotas" icono={CreditCard}>
          {datos.cuotas.length === 0 ? (
            <Vacio texto="No tienes cuotas pendientes." />
          ) : (
            datos.cuotas.map((c) => {
              const marcada = elegidas.has(c.id)
              const iniciada = !!c.en_proceso
              return (
                <Pressable
                  key={c.id}
                  testID={`cuota-${c.id}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: marcada, disabled: ocupado }}
                  disabled={ocupado}
                  onPress={() => alternar(c.id)}
                  style={styles.cuota}
                >
                  <View style={[styles.casilla, marcada && styles.casillaMarcada]}>
                    {marcada && <Check color={colores.sobrePrimario} size={16} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.concepto}>
                      {c.concepto} {c.periodo}
                    </Text>
                    {iniciada ? (
                      <Text style={styles.detalle}>Pago iniciado · toca Pagar para continuar</Text>
                    ) : c.vencida ? (
                      <Text style={[styles.detalle, { color: colores.error }]}>Vencida</Text>
                    ) : null}
                  </View>
                  <Text style={styles.monto}>{pesos(Math.round(c.importe * 100))}</Text>
                </Pressable>
              )
            })
          )}
        </Seccion>
      )}
      {datos && cobro && datos.cuotas.length > 0 && (
        <Seccion titulo="Resumen">
          <Renglon etiqueta="Importe" valor={pesos(cobro.importe)} />
          {cobro.comision > 0 && <Renglon etiqueta={ETIQUETA_COMISION} valor={pesos(cobro.comision)} />}
          <Renglon etiqueta="Total" valor={pesos(cobro.total)} fuerte />
          {datos.comision_a_cargo === 'residente' && <Text style={styles.detalle}>{AVISO_COMISION}</Text>}
          {error ? (
            <Text style={estilos.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : null}
          {aviso ? <Text style={estilos.exito}>{aviso}</Text> : null}
          <BotonPrimario
            testID="pagar"
            titulo={`Pagar ${pesos(cobro.total)}`}
            cargando={enviando === 'pagar'}
            deshabilitado={elegidas.size === 0 || ocupado}
            onPress={() => sesion('pagar')}
          />
          <Pressable
            testID="copiar"
            accessibilityRole="button"
            disabled={elegidas.size === 0 || ocupado}
            onPress={() => sesion('copiar')}
            style={[styles.secundario, (elegidas.size === 0 || ocupado) && { opacity: 0.55 }]}
          >
            <Text style={styles.secundarioTexto}>Copiar enlace</Text>
          </Pressable>
        </Seccion>
      )}
    </Pantalla>
  )
}

function Renglon({ etiqueta, valor, fuerte }: { etiqueta: string; valor: string; fuerte?: boolean }) {
  const styles = useEstilos(crearEstilos)
  return (
    <View style={styles.renglon}>
      <Text style={[styles.detalle, fuerte && styles.fuerte]}>{etiqueta}</Text>
      <Text style={[styles.monto, fuerte && styles.fuerte]}>{valor}</Text>
    </View>
  )
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    volver: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
    volverTexto: { fontFamily: fuentes.textoFuerte, fontSize: 17, color: colores.primario },
    cuota: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espacio.sm,
      paddingVertical: espacio.sm,
      borderTopWidth: 1,
      borderTopColor: colores.borde,
    },
    casilla: {
      width: 24,
      height: 24,
      borderRadius: radio.sm,
      borderWidth: 2,
      borderColor: colores.primario,
      alignItems: 'center',
      justifyContent: 'center',
    },
    casillaMarcada: { backgroundColor: colores.primario },
    concepto: { fontFamily: fuentes.textoMedio, fontSize: 15, color: colores.texto },
    detalle: { fontFamily: fuentes.texto, fontSize: 13, color: colores.secundario },
    monto: { fontFamily: fuentes.textoMedio, fontSize: 15, color: colores.texto },
    fuerte: { fontFamily: fuentes.textoFuerte, fontSize: 16, color: colores.navy },
    renglon: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    confirmacion: { backgroundColor: colores.superficie, borderRadius: radio.xl, padding: espacio.md },
    confirmacionTexto: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: colores.navy, textAlign: 'center' },
    secundario: { alignItems: 'center', paddingVertical: espacio.sm },
    secundarioTexto: { fontFamily: fuentes.textoFuerte, fontSize: 15, color: colores.primario },
  })
