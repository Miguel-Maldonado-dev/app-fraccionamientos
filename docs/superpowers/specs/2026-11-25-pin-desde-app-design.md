# Generar PIN desde la app de residentes — Diseño corto

Estado: aprobado (2026-11-25).

- Intención: si el domicilio aún no tiene PIN, el residente principal lo genera desde la app.
- Reglas: botón "Generar mi PIN" solo si (a) el residente es principal del domicilio, (b) el domicilio no tiene
  PIN, (c) su tipo de cuota incluye el medio `pin`, (d) el domicilio tiene titular en access-core y el
  fraccionamiento instalación. El PIN lo genera access-core (como en la web, `generarPin`). Una sola vez: con PIN
  existente el residente no lo cambia ni lo quita (solo el personal). Moroso: se permite (el permiso de
  access-core decide si abre).
- Sin titular/instalación: la tarjeta dice "Tu PIN aún no está disponible. Contacta a la administración."
- Servidor: `POST /api/app/domicilios/{id}/pin` (Bearer + dispositivo); 403 si no es principal; 409 si ya tiene
  PIN; 422 si el tipo de cuota no incluye PIN o el domicilio no está sincronizado; 429/502 de access-core con
  mensajes; 201 `{ pin }`. `GET /estado` agrega `puede_generar_pin` y `pin_disponible`.
- Pruebas: route (todas las ramas), RPC/estado, pantalla móvil (botón visible solo con las condiciones; al tocar
  muestra el PIN; errores).
