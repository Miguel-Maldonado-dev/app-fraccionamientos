# Códigos QR para visitas: plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development. **Modo sin commits:** el usuario hace todos los commits. Nunca uses `git add`, `git rm` ni `git commit`.

**Objetivo:** que los residentes creen, compartan y revoquen pases QR de access-core desde una pestaña nueva de la app, si el tipo de cuota incluye el medio QR y el domicilio está activo.

**Arquitectura:**
- El cliente de servidor `src/lib/access-core/qr.ts` llama a access-core.
- Las rutas `/api/app/domicilios/[id]/qr` (Next.js 16) validan al residente y llaman a access-core al momento.
- La app Expo tiene una pestaña "QR", un modal "Nuevo pase" y la pantalla del pase.
- WEADMI no guarda ningún QR.

**Stack:** Next.js 16 (lee `node_modules/next/dist/docs` antes de escribir rutas), Vitest, Expo con expo-router y Jest, `react-native-qrcode-svg` y `react-native-view-shot` (con `npx expo install`), y `expo-sharing`.

**Spec:** `docs/superpowers/specs/2026-11-27-qr-visitas-design.md`

## Restricciones globales
- `label`: de 1 a 60 caracteres. `max_uses`: de 1 a 100, con 1 por omisión. Las fechas van en ISO 8601 con zona, y `valid_until` debe ser posterior a `valid_from` y a ahora.
- Contenido del QR: `String(code)` en decimal, como texto plano.
- La API key de access-core vive solo en el servidor (`'server-only'`). Nunca se usa `NEXT_PUBLIC_`.
- Medio habilitable `'qr'`, con la etiqueta "Código QR". No entra en `MEDIOS_SINCRONIZABLES`.
- Inactivo significa `private.moroso_efectivo(domicilio) = true`.
- Errores de las rutas:
  - 403 si falta el medio o el domicilio está inactivo;
  - 409 "El acceso de tu domicilio aún no está listo" si falta la instalación o el titular;
  - 503 "No se pudo conectar con el sistema de acceso, intenta de nuevo" si access-core no responde.
- Texto de la pantalla:
  - "Tu tipo de cuota no incluye códigos QR";
  - "Tu domicilio está inactivo; regulariza tus pagos para crear pases".

## Enfoque de revisión
1. Un residente pide `DELETE` de un QR de otro domicilio, que existe en access-core → 403 y no se revoca.
2. Si el usuario toca dos veces "Crear", se crea un solo pase (misma `X-Idempotency-Key`).
3. Si el medio está deshabilitado pero hay pases existentes, la lista se muestra y se pueden revocar.
4. Las fechas elegidas en el teléfono (UTC-6) se envían con su zona y se muestran en hora local.
5. Si access-core tarda o falla al crear, la app no muestra el pase y presenta el mensaje de error.

---

### Task 1: Cliente de access-core y medio QR

**Archivos:**
- Crear `src/lib/access-core/qr.ts` y `qr.test.ts`.
- Modificar:
  - `src/lib/access-core/tipos.ts` e `index.ts`;
  - `src/lib/constants.ts` (`MEDIOS_HABILITABLES` con `'qr'`) y la etiqueta del medio donde se definan las etiquetas, con su prueba;
  - `docs/integraciones/access-core-openapi.json`, reemplazado con el vigente de `https://access-core-cloud.vercel.app/api/v1/openapi.json`.

**Produce:**
- Tipos `QrCode` y `QrCodeCrear`, iguales al OpenAPI.
- `listarQr(inst: string, holderId: string): Promise<QrCode[]>`
- `obtenerQr(inst: string, id: string): Promise<QrCode>`
- `crearQr(inst: string, cuerpo: QrCodeCrear, idempotencyKey: string): Promise<QrCode>`
- `revocarQr(inst: string, id: string, idempotencyKey: string): Promise<void>`

**Pasos:**
- [ ] Escribir pruebas al estilo de `telefonos.test.ts` que verifiquen la ruta, el método, el cuerpo y la llave de cada función, y que `listarQr` envíe `?holder_id=`.
- [ ] Implementar siguiendo el patrón de `telefonos.ts`.
- [ ] Probar que el formulario del tipo de cuota ofrece "Código QR".
- [ ] Correr `npx vitest run` y `npx tsc --noEmit`.

### Task 2: Rutas `/api/app/domicilios/[id]/qr`

**Archivos:**
- Crear `src/app/api/app/domicilios/[id]/qr/route.ts` (GET y POST) y `src/app/api/app/domicilios/[id]/qr/[qrId]/route.ts` (DELETE).
- Crear la lógica en `src/features/qr/servicio.ts`, con sus pruebas.

**Usa:** lo de la Task 1, y el patrón de autenticación y respuestas de `src/app/api/app/domicilios/[id]/pin` y `aperturas`.

**Produce, en JSON:**
- `GET` → `{ habilitado: boolean, motivo?: 'medio'|'inactivo'|'sin_instalacion'|'sin_titular', pases: QrCode[] }`
- `POST` con body `{label, valid_from, valid_until, max_uses}` y el encabezado `X-Idempotency-Key` (uuid, obligatorio; si falta, 400) → `QrCode`
- `DELETE` → 204

**Pasos:**
- [ ] Hacer `estadoQr(admin, domicilioId)`:
  - lee los medios del tipo de cuota, `moroso_efectivo` (vía RPC; si no existe uno público, crear una migración con un RPC `security definer` de solo lectura), la instalación y el `titular_id`;
  - devuelve `habilitado` y `motivo`.
- [ ] En `GET`, listar aunque no esté habilitado, siempre que haya instalación y titular. Si no los hay, devolver `pases: []`.
- [ ] En `POST`, validar con zod según las restricciones globales y volver a revisar `habilitado`. La llave va como `qr:{domicilioId}:{X-Idempotency-Key}`.
- [ ] En `DELETE`, llamar a `obtenerQr`. Si el `holder_id` no coincide con el del domicilio, responder 403. Si responde 404, devolver 204 sin llamar a revocar.
- [ ] Probar:
  - un residente de otro domicilio → 403;
  - medio ausente → `POST` 403, y `GET` lista pases;
  - domicilio inactivo → 403;
  - sin instalación → 409;
  - `valid_until` en el pasado → 400;
  - 61 caracteres → 400;
  - `max_uses` 101 → 400;
  - error de red de access-core → 503;
  - `DELETE` ajeno → 403 (Enfoque de revisión 1);
  - `DELETE` con 404 → 204;
  - la misma llave se pasa a `crearQr` (Enfoque de revisión 2).
- [ ] Correr `npx vitest run` y `npx tsc --noEmit`.

### Task 3: App móvil, pestaña, alta y pase

**Archivos (en `mobile/`):**
- Crear:
  - `app/(tabs)/qr.tsx`, `app/qr/nuevo.tsx` y `app/qr/[id].tsx`;
  - `src/lib/qr.ts`, con las llamadas a la API y los tipos;
  - pruebas Jest junto a cada archivo.
- Modificar `app/(tabs)/_layout.tsx` para agregar la pestaña "QR", con el ícono `QrCode`, entre "Accesos" y "Cuenta".

**Usa:** las rutas de la Task 2 a través de `api()` de `src/lib/api.ts`, y los componentes `Pantalla`, `Seccion`, `Vacio` y `SelectorDomicilio`, el tema y `useCarga`, igual que en `accesos.tsx`.

**Pasos:**
- [ ] Instalar con `cd mobile && npx expo install react-native-qrcode-svg react-native-view-shot` y agregar sus mocks de Jest si hace falta.
- [ ] Hacer la lista:
  - mostrar "Activos y pendientes" (`status` `active` o `pending`) y "Vencidos";
  - en cada pase: nombre, vigencia en hora local (`es-MX`) y "N usos";
  - si no está habilitado, mostrar el texto del motivo de las restricciones globales y ocultar "Nuevo pase";
  - "Nuevo pase" abre el modal.
- [ ] Hacer el modal "Nuevo pase":
  - campos de nombre, "Desde", "Hasta" (fecha y hora) y usos;
  - por omisión, ahora, hoy a las 23:59 y 1 uso;
  - validar antes de enviar;
  - generar la `X-Idempotency-Key` una vez por formulario y reutilizarla en los reintentos;
  - enviar las fechas con el desfase local (`toISOString` no sirve porque usa Z; ambas son válidas en ISO, pero conserva la zona del teléfono);
  - al terminar bien, ir a `qr/[id]` con el pase.
- [ ] Hacer la pantalla del pase:
  - el QR con el valor `String(code)`, en tamaño grande;
  - nombre, vigencia, usos y domicilio;
  - "Compartir": capturar la tarjeta con `captureRef` y abrir `Sharing.shareAsync`, con el texto `Pase para {label}, válido del {desde} al {hasta}` si el SO lo admite;
  - "Revocar": confirmar con `Alert`, llamar a `DELETE` y volver a la lista.
- [ ] Probar:
  - la lista separa por estado;
  - si no está habilitado, se ve el mensaje y no está el botón;
  - la validación del formulario (nombre vacío, "Hasta" antes de "Desde", usos 0 o 101);
  - un doble envío usa la misma llave;
  - un error 503 muestra el mensaje y no navega (Enfoque de revisión 5);
  - "Compartir" llama a `shareAsync`;
  - "Revocar" llama a `DELETE` después de confirmar.
- [ ] Correr `cd mobile && npx jest` y `npx tsc --noEmit`.

### Task 4: Verificación
- [ ] Correr las suites web y móvil, más `tsc`.
- [ ] Agregar la sección "QR" a `docs/integraciones/access-core-mapeo.md`.
- [ ] **Con autorización del usuario:** hacer una prueba manual contra la instalación local (crear un pase, verlo en access-core y revocarlo).
