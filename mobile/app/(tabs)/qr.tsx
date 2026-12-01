import { useFocusEffect, useRouter } from "expo-router";
import { ChevronRight, Clock, Info, Plus, QrCode } from "lucide-react-native";
import { useCallback, useRef } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BotonPrimario } from "../../src/components/boton-primario";
import { ListaLimitada } from "../../src/components/lista-limitada";
import { Pantalla, Seccion, Vacio } from "../../src/components/pantalla";
import { SelectorDomicilio } from "../../src/components/selector-domicilio";
import { useEstilos, useTema } from "../../src/lib/apariencia";
import {
  cargarQr,
  mensajeMotivo,
  usos,
  vigenciaCorta,
  type QrCode as Pase,
} from "../../src/lib/qr";
import { espacio, fuentes, radio, type Paleta } from "../../src/lib/tema";
import { useCarga } from "../../src/lib/use-carga";
import { useDomicilio } from "../../src/sesion";

function FilaPase({ pase, onPress }: { pase: Pase; onPress: () => void }) {
  const styles = useEstilos(crearEstilos);
  const colores = useTema();
  return (
    <Pressable
      testID={`pase-${pase.id}`}
      accessibilityRole="button"
      onPress={onPress}
      style={styles.fila}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.nombre}>{pase.label}</Text>
        <Text style={styles.sub} numberOfLines={1}>
          {vigenciaCorta(pase)} · {usos(pase.max_uses)}
        </Text>
      </View>
      <ChevronRight color={colores.secundario} size={20} />
    </Pressable>
  );
}

/** Pases QR de visitas del domicilio: crear, ver/compartir y revocar. */
export default function Qr() {
  const { domicilio } = useDomicilio();
  const router = useRouter();
  const styles = useEstilos(crearEstilos);
  const colores = useTema();
  const id = domicilio?.id ?? null;
  const cargar = useCallback(() => cargarQr(id as number), [id]);
  const { datos, error, cargando, refrescar, refrescando, recargar } = useCarga(
    id === null ? null : cargar,
  );

  // Al volver de crear o revocar, recarga sin indicador: con RefreshControl, iOS deja el hueco
  // del spinner y desplaza el contenido. Las dependencias vacías evitan que se repita cuando
  // `recargar` cambia (p. ej. al terminar de cargar el domicilio); el primer enfoque lo cubre useCarga.
  const recargarRef = useRef(recargar);
  recargarRef.current = recargar;
  const primero = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (primero.current) {
        primero.current = false;
        return;
      }
      void recargarRef.current();
    }, []),
  );

  const abrir = (p: Pase) =>
    router.push({ pathname: "/qr/[id]", params: { id: p.id } });
  const vigentes =
    datos?.pases.filter(
      (p) => p.status === "active" || p.status === "pending",
    ) ?? [];
  // Cualquier estado distinto de activo/pendiente se agrupa como vencido.
  const vencidos =
    datos?.pases.filter(
      (p) => p.status !== "active" && p.status !== "pending",
    ) ?? [];

  return (
    <Pantalla
      titulo="Visitas"
      conLogo
      cabecera={<SelectorDomicilio />}
      cargando={cargando}
      error={error}
      onRefrescar={refrescar}
      refrescando={refrescando}
    >
      {datos && (
        <>
          {datos.habilitado ? (
            <BotonPrimario
              testID="nuevo-pase"
              titulo="Nuevo pase"
              icono={Plus}
              onPress={() => router.push("/qr/nuevo")}
            />
          ) : (
            <View style={styles.notaCaja} testID="qr-deshabilitado">
              <Info color={colores.primario} size={20} strokeWidth={1.8} />
              <Text style={styles.nota}>{mensajeMotivo(datos.motivo)}</Text>
            </View>
          )}
          <Seccion titulo="Activos y pendientes" icono={QrCode}>
            {vigentes.length === 0 ? (
              <Vacio texto="Sin pases activos." />
            ) : (
              <ListaLimitada
                testID="vigentes"
                items={vigentes}
                render={(p) => (
                  <FilaPase key={p.id} pase={p} onPress={() => abrir(p)} />
                )}
              />
            )}
          </Seccion>
          {vencidos.length > 0 && (
            <Seccion titulo="Vencidos" icono={Clock}>
              <ListaLimitada
                testID="vencidos"
                items={vencidos}
                render={(p) => (
                  <FilaPase key={p.id} pase={p} onPress={() => abrir(p)} />
                )}
              />
            </Seccion>
          )}
        </>
      )}
    </Pantalla>
  );
}

const crearEstilos = (colores: Paleta) =>
  StyleSheet.create({
    fila: {
      flexDirection: "row",
      alignItems: "center",
      gap: espacio.sm,
      paddingVertical: espacio.sm,
      borderTopWidth: 1,
      borderTopColor: colores.borde,
    },
    nombre: {
      fontFamily: fuentes.textoMedio,
      fontSize: 15,
      color: colores.texto,
    },
    sub: {
      fontFamily: fuentes.texto,
      fontSize: 13,
      color: colores.secundario,
      marginTop: 2,
    },
    notaCaja: {
      flexDirection: "row",
      alignItems: "center",
      gap: espacio.sm,
      backgroundColor: colores.azulSuave,
      borderRadius: radio.lg,
      padding: espacio.md,
    },
    nota: {
      flex: 1,
      fontFamily: fuentes.texto,
      fontSize: 14,
      color: colores.secundario,
    },
  });
