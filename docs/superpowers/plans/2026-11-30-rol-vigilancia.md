# Rol vigilancia — Plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development. **Modo sin commits:** nunca uses `git add`, `git rm` ni `git commit`. Supabase solo en local con `supabase migration up --local </dev/null`; nunca `db reset`. Regenera `src/lib/supabase/database.types.ts` igual que se generó antes. Lee `node_modules/next/dist/docs` antes de tocar páginas, acciones o rutas de Next 16. La interfaz va en español. No toques `mobile/`.

**Objetivo:** que el rol `vigilancia` vea solo Inicio, Domicilios (vista restringida) y Aperturas desde caseta, sin ningún acceso a información financiera ni a medios de acceso, ni en la interfaz ni en la base de datos.

**Spec (autoridad):** `docs/superpowers/specs/2026-11-30-rol-vigilancia-design.md`

## Restricciones globales
- El bloqueo se aplica en el menú, en la página (con un guard en el servidor), en las acciones de servidor y en la RLS.
- **Teléfono enmascarado:** los primeros 3 dígitos y los últimos 2, por ejemplo `614 *** **67`.
- **Límite de "Ver teléfono":** 30 por hora por usuario. Al pasarlo: "Has consultado demasiados teléfonos, espera un momento".
- **Motivos de apertura:** Visita, Proveedor o servicio, Paquetería, Emergencia, Residente sin tarjeta o control, Otro. "Visita" exige domicilio; "Otro" exige una nota de hasta 120 caracteres.
- **`requestedBy`:** "Vigilancia · {nombre}", de máximo 120 caracteres.
- **Migraciones nuevas, en este orden:**
  - `20261206090000` (Task 1)
  - `20261206090100` (Task 2)
  - `20261206090200` (Task 3)
  - `20261206090300` (Task 4)
- Las pruebas pgTAP no deben depender de datos que ya existan en la base local.

## Enfoque de revisión
1. Vigilancia no puede leer por API (con su sesión) cuotas, pagos, movimientos, tarjetas, controles, pines, teléfonos de acceso ni la tabla `residentes` completa.
2. Vigilancia solo obtiene el teléfono completo a través de la acción, que deja registro.
3. Una apertura de vigilancia sin titular configurado no llama a access-core.
4. Los demás roles (administrador, tesorero, comité) conservan sus accesos actuales.
5. El administrador ve las bitácoras; vigilancia no ve las de otros guardias.

---

### Task 1: Permisos de vigilancia (menú, páginas, acciones y RLS)
- En `src/components/layout/nav-items.ts`, vigilancia ve solo Inicio, Domicilios y Aperturas. La ruta `/aperturas` se crea en la Task 4; aquí basta con el elemento del menú, solo para vigilancia.
- Guards de servidor en las páginas y acciones de Cuotas, Pagos, Movimientos, Reportes, Accesos, Residentes, Usuarios y Configuración que excluyan a vigilancia. Revisa `requireRole`, `hasRole`, `runAction` y `ROLES_GESTION` y cómo se usan.
- Migración `20261206090000`: revisa la RLS de `select` de cuotas, pagos, `movimientos_financieros`, recargos y descuentos, tarjetas, controles, `pines_acceso`, `telefonos_acceso`, residentes, `pagos_en_linea` y las vistas que se apoyan en ellas. Excluye a vigilancia sin quitar el acceso a los demás roles.
- Pruebas: pgTAP con una sesión de vigilancia (0 filas en cada tabla y vista), y Vitest del menú y de los guards.

### Task 2: Domicilios de vigilancia y "Ver teléfono"
- Migración `20261206090100`:
  - tabla `consultas_telefono_vigilancia` (id, `created_at`, `fraccionamiento_id`, `user_id`, `domicilio_id`, `residente_id`), con RLS que permite al administrador del fraccionamiento leer las de su fraccionamiento y escritura solo con service-role;
  - RPC `security definer` `domicilios_vigilancia(p_busqueda text)`, que devuelve: `domicilio_id`, dirección, `residente_principal` (nombre), `telefono_mascara`, `tiene_telefono` y `acceso_activo` (bool, a partir de `private.moroso_efectivo`). Solo para el rol vigilancia del fraccionamiento actual.
- Acción `verTelefonoVigilancia(domicilioId)`: valida el rol y el fraccionamiento, aplica el límite, registra la consulta y devuelve el teléfono completo.
- Vista de `/domicilios` para vigilancia: búsqueda y tabla con Dirección, Residente principal, Teléfono (enmascarado, con el botón "Ver teléfono") y Estado ("Acceso activo" o "Acceso restringido"). Sin detalle: `/domicilios/[id]` redirige o responde 404 para vigilancia.
- Pruebas: pgTAP de la RPC (otro rol → vacía o error; otro fraccionamiento → sin filas) y Vitest de la acción (límite, registro) y de la vista.

### Task 3: Titular de vigilancia (consola)
- Migración `20261206090200`: `fraccionamientos.titular_vigilancia_id uuid null` y `fraccionamientos.perfil_vigilancia_id uuid null`.
- Consola, en la pestaña Accesos del fraccionamiento, sección "Aperturas de vigilancia":
  - "Crear titular de vigilancia" crea un titular de tipo persona llamado "Vigilancia WEADMI" en access-core. Es idempotente: si ya hay id, no crea otro. Usa el cliente `src/lib/access-core` (revisa `titulares.ts`).
  - Selector "Permiso de vigilancia" con los perfiles de `listarPerfilesDe`. Al guardar, agrega el titular a ese perfil y lo quita del anterior, con el mismo `PUT` de titulares por perfil que usa la sincronización. Revisa `src/features/sincronizacion/permisos-lote.ts` para no pisar a los titulares que ya tenga el perfil.
  - Estado: "Sin configurar", "Listo" o "Error de sincronización".
- Pruebas: Vitest con access-core simulado (idempotencia, cambio de perfil, errores).

### Task 4: Pantalla Aperturas desde caseta
- Migración `20261206090300`:
  - `aperturas_remotas.domicilio_id` pasa a ser nullable;
  - nuevas columnas `origen text not null default 'app'` (check: 'app' o 'vigilancia'), `motivo text` y `nota text`;
  - RLS para que el administrador lea las de su fraccionamiento y vigilancia solo las suyas.
- Página `/aperturas`, solo para vigilancia: los botones de `app_botones` del fraccionamiento, cada uno con un diálogo de motivo, domicilio (búsqueda con la RPC de la Task 2) y nota, y el botón "Abrir".
- Acción `abrirDesdeCaseta(botonId, motivo, domicilioId?, nota?)`: valida, revisa el titular de vigilancia, llama a `abrirSalida` con `holderId: titular_vigilancia_id` y el `requestedBy` de vigilancia, aplica el mismo límite que la app y lo registra con `origen = 'vigilancia'`. Mensajes y colores de resultado como en la app.
- Sin titular configurado: "Las aperturas desde caseta aún no están configuradas. Pide al administrador de la plataforma que las active".
- Pruebas: Vitest (validación, sin titular, resultado registrado, límite) y pgTAP de la RLS de la bitácora.

### Task 5: Inicio de vigilancia y bitácoras del administrador
- Inicio para vigilancia: "Mis aperturas de hoy" (conteo y las últimas 5) y "Pases QR vigentes hoy" del fraccionamiento (desde access-core: `listarQr` sin `holder_id`, filtrando por `status` y vigencia, con el domicilio que corresponde a cada titular), más accesos rápidos. Sin ningún dato financiero.
- En la página Accesos del administrador: pestañas "Aperturas de vigilancia" (fecha, guardia, acceso, motivo, domicilio, resultado) y "Consultas de teléfono", con filtro de fechas.
- Pruebas: Vitest de los dos.
