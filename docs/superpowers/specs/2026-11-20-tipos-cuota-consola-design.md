# Tipos de cuota en la consola — Diseño corto

Estado: aprobado (2026-11-20).

- **Intención:** el super admin necesita crear los tipos de cuota (con perfiles de acceso al corriente y
  moroso) al dar de alta un fraccionamiento, antes de la carga masiva de domicilios (`tipo_cuota`).
- **Enfoque (único sensato):** reutilizar `TiposCuotaSection` de Configuración en la consola. La pestaña
  "Reglas de cobro" (`cobro`) se renombra **"Cobro"** y muestra arriba Tipos de cuota y abajo las reglas.
  Descartado: pestaña aparte (fragmenta lo de cobro) o pantalla duplicada (código repetido).
- **Servidor:** acción de consola `guardarTipoCuotaConsola(fraccionamientoId, id, input)` con
  `requireSuperAdmin` que llama a `guardarTipoCuotaEn(fraccionamientoId, …)` existente; perfiles desde la
  instalación del fraccionamiento (si no hay instalación, sin perfiles, igual que hoy).
- **Sin cambios** para el administrador en Configuración.
- **Ayuda en Carga masiva:** "Orden sugerido: 1) asigna la instalación de access-core, 2) crea los tipos de
  cuota en Cobro, 3) carga domicilios, 4) carga tarjetas y controles."
- **Pruebas:** la consola muestra Tipos de cuota en `tab=cobro`; la acción rechaza a no super admin y
  pasa el `fraccionamientoId`; la etiqueta de la pestaña es "Cobro".
