# Códigos QR para visitas desde la app móvil — Diseño

## 1. Intención
Los residentes necesitan dar acceso a sus visitas sin compartir su PIN ni sus tarjetas. access-core ya tiene un módulo de QR.

Desde una pestaña nueva de la app, el residente:
- crea pases QR con nombre, vigencia y número de usos;
- los comparte, por ejemplo por WhatsApp;
- los revoca cuando quiera.

## 2. Metas, no metas y anti-metas
- **Metas:**
  - Una pestaña **"QR"** en el menú inferior de la app, entre "Accesos" y "Cuenta", con:
    - la lista de pases del domicilio;
    - un botón para crear un pase;
    - el detalle del pase, con la imagen QR, para compartir o revocar.
  - Los QR quedan a nombre del titular del domicilio. **Cualquier residente con app** del domicilio puede ver, crear y revocar todos sus pases (decisión del usuario).
  - Un nuevo medio **"QR"** que se puede seleccionar en el tipo de cuota. Sin ese medio, nadie del domicilio puede crear pases.
  - Un domicilio **inactivo**, es decir con `private.moroso_efectivo` verdadero (incluye el acceso forzado a inactivo), no puede crear pases.
- **No metas:**
  - Ver o administrar los QR desde la web.
  - Guardar los QR en WEADMI.
  - Editar un QR. La API no lo permite: se revoca y se crea otro.
  - Notificaciones de uso.
- **Anti-metas:**
  - Que un residente vea, cree o revoque pases de un domicilio que no es suyo.
  - Que la app muestre un pase como creado si access-core no lo creó.
  - Que la API key de access-core llegue al teléfono del residente.

## 3. Enfoques
- **A, elegido por el usuario:** la app llama a rutas `/api/app/domicilios/{id}/qr` del servidor de WEADMI. El servidor valida al residente y llama a access-core al momento. Nada se guarda en WEADMI.
- **B, descartado:** guardar una copia local y sincronizarla por la cola. El pase no estaría listo al crearlo y se duplicarían datos que ya guarda access-core.

## 4. Diseño

### 4.1 API de access-core que se usa
Ver `docs/integraciones/access-core-openapi.json`; hay que actualizarlo con el OpenAPI vigente.

- **Crear:** `POST /installations/{id}/qr-codes` con `{holder_id, label (≤60), valid_from, valid_until (ISO 8601 con zona), max_uses (1–100, por omisión 1)}`.
  - La respuesta trae `QrCode`: `id`, `code` (entero), `label`, `valid_from`, `valid_until`, `max_uses`, `status` (`pending|active|expired`) y `created_at`.
- **Listar:** `GET /installations/{id}/qr-codes?holder_id=…`. Devuelve los no revocados, los más nuevos primero; los vencidos aparecen hasta 30 días después de vencer.
- **Revocar:** `DELETE /installations/{id}/qr-codes/{qrId}`, que responde 204.
- **El contenido del QR** es el `code` en decimal, como texto plano. La imagen la genera la app.

### 4.2 Cliente de servidor
Va en `src/lib/access-core/qr.ts`:
- `listarQr(inst, holderId)`
- `crearQr(inst, cuerpo, idempotencyKey)`
- `revocarQr(inst, id, idempotencyKey)`

Los tipos `QrCode` y `QrCodeCrear` van en `tipos.ts`. El archivo lleva `'server-only'`, igual que el resto del cliente.

### 4.3 Rutas de la app
Van en `src/app/api/app/domicilios/[id]/qr/`. Siguen el patrón de autenticación de `pin` y `aperturas` (residente vinculado al domicilio).

- **`GET`:** responde `{ habilitado, motivo?, pases: QrCode[] }`.
  - `habilitado` es falso con `motivo: 'medio' | 'inactivo' | 'sin_instalacion' | 'sin_titular'`.
  - Con el medio deshabilitado, igual se listan los pases que ya existan, para poder revocarlos.
- **`POST`:** valida con zod:
  - `label` de 1 a 60 caracteres, obligatorio (decisión mía: sirve para identificar el pase al compartirlo);
  - `valid_from` y `valid_until` con zona;
  - `valid_until` posterior a `valid_from` y posterior a ahora;
  - `max_uses` de 1 a 5 (access-core admite hasta 100; WEADMI lo limita a 5).

  Además, vuelve a revisar el medio y la inactividad. La llave de idempotencia la manda la app (`X-Idempotency-Key`, un uuid por intento de envío), para que un reintento no cree dos pases. Responde con el `QrCode` creado.
- **`DELETE /qr/{qrId}`:** antes de revocar, confirma con `GET /qr-codes/{qrId}` que el `holder_id` del pase sea el titular del domicilio. Un 404 de access-core se considera ya revocado.
- **Errores:**
  - Si el medio no está o el domicilio está inactivo, responde 403 con un mensaje claro.
  - Si falta la instalación o el titular, responde 409 con "El acceso de tu domicilio aún no está listo".
  - Si access-core está caído o hay un timeout, responde 503 con "No se pudo conectar con el sistema de acceso, intenta de nuevo".
- **Inactivo:** se calcula con `private.moroso_efectivo`, mediante un RPC o la consulta de estado que ya usa la app.

### 4.4 Medio "QR" en el tipo de cuota
- Se agrega `'qr'` a `MEDIOS_HABILITABLES` (`src/lib/constants.ts`), con la etiqueta "Código QR" en el formulario del tipo de cuota.
- No entra en `MEDIOS_SINCRONIZABLES`, porque no hay nada que sincronizar.
- Si se quita el medio, los pases que ya existen no se revocan solos. Siguen funcionando hasta vencer y en la app se pueden revocar (decisión mía).
- Si el domicilio pasa a inactivo, los pases que ya existen abren con los permisos del titular, que en ese momento son los del perfil de moroso.

### 4.5 App móvil
- **Pestaña:** se crea `mobile/app/(tabs)/qr.tsx` y se agrega en `(tabs)/_layout.tsx` con el título "QR" y el ícono `QrCode` de lucide.
  - Usa el selector de domicilio de las otras pestañas.
  - La lista se separa en "Activos y pendientes" y "Vencidos". Cada pase muestra el nombre, la vigencia (fechas locales) y los usos.
  - Si no está habilitado, se muestra el estado vacío con el motivo:
    - "La generación de pases no está disponible para tu domicilio" (para medio ausente y para domicilio inactivo, sin dar el motivo).

- **Crear un pase:** se abre como modal (`mobile/app/qr/nuevo.tsx`) con:
  - el nombre o descripción;
  - "Desde" y "Hasta", con fecha y hora. Por omisión van de ahora a hoy a las 23:59;
  - los usos, de 1 a 5, con 1 por omisión.

  Las fechas se envían con la zona del teléfono. Al guardar, se abre el pase.
- **Pase:** se abre en `mobile/app/qr/[id].tsx` y muestra:
  - el QR grande, generado con `react-native-qrcode-svg`, que es la dependencia nueva;
  - el nombre, la vigencia, los usos, el domicilio y el fraccionamiento;
  - el botón **"Compartir"**, que captura la tarjeta del pase como imagen con `react-native-view-shot`, también dependencia nueva, y abre la hoja nativa de compartir con `expo-sharing`. Así se puede elegir WhatsApp u otra app, y se acompaña de un texto con el nombre y la vigencia;
  - el botón **"Revocar"**, que pide confirmación.

  Las dependencias nuevas se instalan con `npx expo install`, para que sean compatibles con la versión de Expo.

## 5. Decisiones mías (corregibles)
- La pestaña se llama "QR" y va entre "Accesos" y "Cuenta".
- El nombre del pase es obligatorio.
- Por omisión, el pase va de ahora a hoy a las 23:59 y tiene 1 uso.
- Quitar el medio o pasar a inactivo no revoca los pases que ya existen.
- Se comparte como imagen por medio de la hoja nativa, no con un enlace directo a WhatsApp, porque la hoja permite elegir la app.

## 6. Pruebas
- **Vitest (web):**
  - el cliente `qr.ts`;
  - las rutas: autorización por domicilio, medio, inactivo, validación, idempotencia, revocar un pase ajeno con 403 y un 404 tratado como ya revocado;
  - el formulario del tipo de cuota con "Código QR".
- **Jest (móvil):**
  - la pestaña con lista, vacío y deshabilitado;
  - la validación del formulario;
  - el pase con los botones de compartir y revocar.
- **Verificación manual** contra la instalación local enlazada: crear un pase, verlo en access-core, compartirlo en el simulador y revocarlo. Se hace solo con autorización.
