# Cobranza de la plataforma — Diseño

Estado: aprobado (2026-11-28).

## Intención
La plataforma cobra a cada fraccionamiento una mensualidad por póliza de soporte y uso de la app. Se quiere
llevar el control digital: generar cuotas mensuales, registrar pagos y emitir un recibo (PDF) que el super
admin o cobranza descarga en la consola y envía a los administradores. **No** desactiva fraccionamientos ni
afecta su operación. Los administradores de fraccionamiento no ven nada de esto (opción A).

## Roles
- Nuevo rol de consola `cobranza` (enum `rol_usuario`, sin fraccionamiento, igual que super_admin/soporte).
- La sección **Cobranza** solo la ven y usan **super_admin** y **cobranza**. **Soporte NO.**
- Cobranza **no** ve ni toca nada más: ni Inicio/métricas, ni fraccionamientos (detalle, domicilios, usuarios,
  accesos, carga masiva), ni usuarios de consola. Debe cumplirse en la base (RLS) y en el servidor, no solo en
  el menú. Ojo: hoy `private.es_super_admin()` = super_admin o soporte (usuario de plataforma) y da acceso a casi
  todo; cobranza NO debe entrar en esa función.
- Al iniciar sesión, cobranza llega directo a `/admin/cobranza`. Cualquier otra ruta de `/admin` ⇒ 404 para
  cobranza. Soporte ⇒ 404 en `/admin/cobranza`.
- El super admin crea usuarios de cobranza en "Usuarios de consola" (tercera opción de rol, con descripción).

## Datos (tablas nuevas, separadas de las de domicilios)
- `fraccionamientos.mensualidad` numeric(12,2) not null default 0, >= 0. Solo super_admin/cobranza la cambian
  (el administrador del fraccionamiento no; soporte tampoco).
- `cuotas_plataforma`: fraccionamiento_id, anio, mes, importe (> 0), fecha_vencimiento (día 10 del mes),
  estatus (pendiente | pagado | cancelada; "Vencido" = pendiente con vencimiento < hoy, calculado),
  cancelada_motivo/cancelada_por/cancelada_en, created_at/by. Único (fraccionamiento_id, anio, mes).
  Borrar fraccionamiento ⇒ cascada (actualizar `eliminar_fraccionamiento` si hace falta).
- `pagos_plataforma`: cuota_id (único: un pago por cuota), fecha_pago, metodo_pago_id (tabla `metodos_pago`
  existente), referencia (texto libre opcional), folio (uuid o secuencia legible), importe (= importe de la
  cuota), registrado_por, created_at. Registrar pago marca la cuota pagado; no se puede pagar una cancelada.
- RLS: solo super_admin y cobranza (nueva función `private.es_cobranza()` = rol actual in (super_admin, cobranza)).

## Operaciones
- Generar cuotas (año, mes): una cuota por fraccionamiento **activo** con mensualidad > 0; omite los que ya
  tienen ese mes. Devuelve cuántas creó y cuántas omitió.
- Registrar pago (fecha, método, referencia). Cancelar cuota (motivo obligatorio). Reactivar cancelada.
  Eliminar pago (deshacer error) ⇒ cuota vuelve a pendiente (opcional, si es barato).
- Editar mensualidad de un fraccionamiento.

## Recibo PDF
Reutiliza el generador de recibos de domicilios (`src/features/pagos/recibo/*`, mismo diseño y logo). Título
"Recibo de pago — Póliza de soporte y uso de la plataforma"; datos: fraccionamiento, periodo (Mes Año), importe,
fecha de pago, método, referencia, folio. Ruta de descarga solo para super_admin/cobranza.

## Pantallas (consola)
- Menú: "Cobranza" (icono de recibo/billete) para super_admin y cobranza. Cobranza ve solo este ítem.
- `/admin/cobranza`: tarjetas de métricas (cobrado del mes, pendiente, vencido); tabla de fraccionamientos con
  mensualidad, cuotas pendientes, vencidas y último pago; filtro por estatus; botón "Generar cuotas" (diálogo
  año/mes con resumen al terminar). Fila ⇒ detalle.
- `/admin/cobranza/[id]`: nombre, mensualidad editable, tabla de cuotas (periodo, importe, vencimiento, estatus,
  acciones: Registrar pago, Cancelar, Reactivar, Recibo). Misma estética y comportamiento responsive (tarjetas en
  celular) que el resto de la consola.

## Pruebas
pgTAP: permisos (cobranza sí; soporte, administrador, otro rol no), cobranza no ve fraccionamientos/domicilios
ajenos a cobranza, unicidad por mes, no pagar cancelada, estatus vencido. Vitest: acciones (guardas por rol,
generar omite existentes/inactivos/sin mensualidad), recibo, pantallas, menú y guardas de página por rol.
