# Eliminar domicilio — Diseño corto

Estado: borrador para aprobación (2026-11-22).

- **Intención:** borrar un domicilio dado de alta por error, con todos sus datos.
- **Quién:** administrador (su fraccionamiento, app) y super admin (consola). Validación en servidor.
- **Regla:** si el domicilio tiene **pagos** (de cuota o extra) no se puede eliminar: "Este domicilio tiene
  pagos registrados y no se puede eliminar." (la base ya lo impide con la FK de `pagos`).
- **Qué se borra (cascada existente):** residentes, tipo de cuota asignado, tarjetas, controles, PIN,
  teléfonos de acceso, cuotas (con recargos, descuentos e historial de cancelación).
- **access-core (enfoque A, elegido):** si el domicilio tiene `titular_id` y el fraccionamiento tiene
  instalación, antes de borrar se encola una tarea "borrar titular" con el id del titular en su carga;
  la cola la envía y reintenta. Borrar el titular en access-core borra sus tarjetas, controles y PIN.
  Sin titular o sin instalación, solo se borra localmente. Descartado B (llamada directa): con access-core
  caído no se podría borrar y puede quedar a medias.
- **Cuentas de la app:** sus residentes solo se desvinculan de ese domicilio (la fila de residente se borra;
  la cuenta sigue con sus otros domicilios).
- **UI:** botón "Eliminar domicilio" (rojo) en el detalle del domicilio (app y consola). Si tiene pagos,
  el botón está deshabilitado con el aviso. Si no, diálogo con el resumen ("Se eliminarán: N residentes,
  N cuotas, N tarjetas, N controles, PIN") y campo para **escribir la dirección**; confirmar ⇒ borra,
  toast "Domicilio eliminado" y regresa al listado de domicilios.
- **Datos que no se tocan:** registros de aperturas remotas y bitácoras (historial).
- **Pruebas:** con pagos ⇒ error sin borrar; sin pagos ⇒ borra todo y encola borrar titular con su id;
  sin titular ⇒ no encola; tesorero ⇒ sin permiso; administrador de otro fraccionamiento ⇒ no encuentra;
  diálogo exige la dirección exacta.
