# Eliminar fraccionamiento — Diseño corto

Estado: aprobado (2026-11-26).

- **Intención:** al terminar un contrato, borrar de la plataforma todos los datos del fraccionamiento
  (vaciar la base y no conservar información del cliente).
- **Quién:** solo super admin, desde la consola (lista de fraccionamientos, menú ⋯ → "Eliminar").
- **Enfoque (único sensato):** función `public.eliminar_fraccionamiento(id)` security definer que borra en
  orden dentro de una transacción (todo o nada). Descartado: borrar tabla por tabla desde el servidor (puede
  quedar a medias) y cascadas en las FK (protegen pagos/movimientos a propósito).
- **access-core (A, elegido):** no se toca; la instalación se limpia a mano. Descartado B (encolar borrar
  titulares: lento por el límite de 120/min y deja el borrado local esperando).
- **Seguridad:** 1) el fraccionamiento debe estar inactivo (`activo = false`), si no la función falla y el
  botón sale deshabilitado con "Desactiva el fraccionamiento antes de eliminarlo"; 2) escribir el nombre
  exacto; 3) resumen previo "Se eliminarán: N domicilios, N residentes, N tarjetas, N controles, N cuotas,
  N pagos, N movimientos, N cuentas de usuario. Esta acción no se puede deshacer."
- **Qué se borra:** todas las filas con su `fraccionamiento_id` y dependientes (configuración, reglas,
  catálogos, domicilios, residentes, accesos, cuotas, pagos, movimientos, botones, aperturas, cola), y las
  cuentas de auth de su personal y de residentes sin domicilios en otro fraccionamiento.
- **No se borra:** access-core y los logs del servidor.
- **Después:** toast "Fraccionamiento eliminado" y regreso a la lista.
- **Pruebas:** activo ⇒ rechazo; no super admin ⇒ 42501; borra todo (ninguna fila con su id); otro
  fraccionamiento intacto; residente con otro fraccionamiento conserva cuenta; diálogo exige el nombre.
