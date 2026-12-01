# Enlace público del pase QR — Diseño

## Intención
Algunas visitas, como los conductores de plataformas, no pueden recibir imágenes. El residente necesita un enlace que se pueda pegar en cualquier chat y que, al abrirlo, muestre el pase con su QR.

## Metas, no metas y anti-metas
- **Meta:** botón **"Copiar enlace"** en la pantalla del pase de la app. Junto a "Compartir", copia una URL corta del tipo `https://weadmi.com/p/{token}`.
- **Meta:** página pública `/p/{token}` que no pide iniciar sesión.
  - Muestra el mismo pase que la app: nombre, QR, Desde/Hasta, usos, estado, domicilio y fraccionamiento.
  - Funciona en celular.
- **No meta:** que la visita pueda editar o revocar el pase desde la página.
- **No meta:** estadísticas de aperturas del enlace.
- **Anti-metas:**
  - un enlace que se pueda adivinar;
  - un enlace que siga mostrando un QR revocado o vencido;
  - exponer en la página datos que no estén en el pase: nada de nombres de residentes, teléfonos ni ids.

## Enfoque
**A, elegido por el usuario: enlace corto guardado en WEADMI.**
- Se descartó B, el enlace firmado sin tabla, porque la URL es larga y se ve sospechosa en un chat, y porque obliga a rotar una clave secreta.
- WEADMI solo guarda el token. Los datos del pase siempre se consultan en access-core.

## Diseño

**1. Tabla `qr_enlaces`** (migración nueva):

| Columna | Tipo |
|---|---|
| `token` | `text`, PK, 16 caracteres base62 aleatorios (~95 bits) |
| `qr_id` | `uuid`, único |
| `domicilio_id` | `bigint` |
| `fraccionamiento_id` | `bigint` |
| `created_at` | |

- Tiene FK compuesta a `domicilios (id, fraccionamiento_id)` con `on delete cascade`.
- RLS está activado y no tiene políticas: solo la usa el servidor con service-role.

**2. Ruta de la app** `POST /api/app/domicilios/{id}/qr/{qrId}/enlace` → `{ url }`:
- Valida al residente igual que las demás rutas de QR.
- Confirma en access-core que el pase es del titular del domicilio y que no está vencido; si está vencido, responde 409 con el mensaje "El pase ya venció".
- Reutiliza el token si ya existe para ese `qr_id`; así, pedirlo dos veces da la misma URL.
- La URL usa `PUBLIC_SITE_URL`, una variable de entorno solo del servidor (`https://weadmi.com` en producción). Si no está definida, usa el origen de la petición, que es lo que pasa en local.

**3. Página pública** `src/app/p/[token]/page.tsx`:
- Es un server component que corre sin sesión; el proxy de autenticación la deja pasar.
- Busca el token con service-role. Con el `qr_id` y la instalación del fraccionamiento llama a `obtenerQr` y comprueba que el `holder_id` sea el titular del domicilio.
- **Si no existe, está revocado (404), vencido o el titular no coincide:** muestra "Este pase ya no está disponible", sin más detalles.
- **Si access-core falla:** muestra "No se pudo cargar el pase, intenta de nuevo más tarde".
- El QR se dibuja en el servidor como SVG, con el texto `String(code)`.
- La tarjeta reproduce el diseño de la app: banda azul con el nombre, QR con esquinas, Desde/Hasta, usos y estado, domicilio y logo abajo. Siempre usa colores claros.
- Lleva `robots: noindex`, no se guarda en caché (`dynamic`, sin store) y tiene título "Pase de visita — WEADMI".

**4. Al revocar un QR** desde la app, también se borra su fila en `qr_enlaces`.

**5. App móvil:**
- Botón secundario **"Copiar enlace"**, con el ícono `Link`, debajo de "Compartir".
- Al tocarlo, pide la URL, la copia con `expo-clipboard` y muestra "Enlace copiado".
- Si el pase está vencido, no se muestra el botón.

## Decisiones mías (corregibles)
- El token tiene 16 caracteres.
- Se usa un solo enlace por pase, que se reutiliza.
- La página muestra el domicilio y el fraccionamiento, porque el conductor necesita la dirección.
- Un pase vencido no genera enlace.

## Pruebas
- **Vitest:**
  - la ruta del enlace: pertenencia, reutilización del token, pase ajeno con 403 y pase vencido con 409;
  - la página: token inexistente, pase revocado, pase vencido, titular distinto y pase válido, que muestra el QR y los datos;
  - al revocar, se borra el enlace.
- **Jest:** el botón copia la URL y muestra el aviso; con el pase vencido, el botón no aparece.
- **Verificación manual:** abrir el enlace en un navegador sin sesión.
