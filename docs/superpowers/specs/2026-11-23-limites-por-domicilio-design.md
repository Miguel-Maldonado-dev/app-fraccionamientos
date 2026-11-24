# Límites por domicilio — Diseño corto

Estado: borrador para aprobación (2026-11-23).

- **Intención:** evitar demasiados accesos por domicilio. El super admin fija por fraccionamiento cuántos
  residentes, tarjetas y controles puede tener cada domicilio.
- **Enfoque (A, elegido):** el tope de residentes aplica al **total de residentes registrados**; dentro de
  él, el administrador decide cuántos tienen acceso a la app. Descartado B (solo acceso a la app).
- **Datos:** `fraccionamientos.max_residentes` (default 5), `max_tarjetas` (default 5), `max_controles`
  (default 2), enteros 1–50, solo super admin (el administrador sigue pudiendo cambiar únicamente
  `max_residentes_app`). Regla: `max_residentes_app <= max_residentes`; si el super admin baja
  `max_residentes` por debajo, `max_residentes_app` se ajusta al nuevo tope.
- **Teléfonos de acceso:** mismo tope que residentes (se ligan al residente; los manuales también cuentan).
- **Validación en la base** (triggers `before insert`): al agregar residente, tarjeta, control o teléfono
  a un domicilio que ya llegó a su tope ⇒ error "Este domicilio ya tiene el máximo de <residentes|
  tarjetas|controles|teléfonos> (N)." Domicilios que ya exceden un tope nuevo **no se tocan**; solo no se
  puede agregar más hasta bajar del tope.
- **Consola (super admin):** en Accesos · Configuración, tarjeta **"Límites por domicilio"** con los tres
  campos y "Guardar".
- **App (administrador):** en Configuración el campo de acceso a la app acepta de 1 al tope de residentes
  e indica "Máximo N (lo define la plataforma)". En el detalle del domicilio, las secciones muestran
  "N de M" y el botón de agregar se deshabilita al llegar al tope.
- **Carga masiva:** respeta los topes; las filas que los excedan salen como error en la vista previa.
- **App móvil:** el residente principal no puede agregar más residentes que el tope (ya muestra "N de M"
  con el límite de app; pasa a usar el tope de residentes para el alta).
- **Pruebas:** pgTAP (permisos de los campos, triggers de tope, ajuste de `max_residentes_app`),
  vitest (acciones, formularios, carga masiva), jest (alta en la app móvil).
