# App de residentes como PWA — Diseño

## 1. Intención
La app nativa de residentes (Expo, en `mobile/`) se publicará en las tiendas, pero eso tardará. Mientras tanto, y para quien no pueda instalar la app, se publica la **misma app como PWA**: se abre en el navegador del celular y se instala en la pantalla de inicio. Es el MVP con el que se sale primero.

## 2. Metas, no metas y anti-metas
- **Metas:**
  - La PWA tiene las mismas pantallas y funciones que la app nativa: Inicio con aperturas, Domicilio con cuotas y recibos, Accesos, Visitas (pases QR: crear, compartir, copiar enlace y revocar), Cuenta, Pagar en línea, cambio de contraseña y agregar residente.
  - **Paridad obligatoria (decisión del usuario):** todo cambio a la app móvil debe quedar igual en la PWA. Se cumple con un solo código fuente y una verificación automática.
  - Se puede instalar: manifiesto, íconos, color de tema y pantalla completa (`display: standalone`). Funciona en Safari de iPhone y en Chrome de Android.
- **No metas:**
  - Notificaciones push en la PWA.
  - Uso sin conexión, más allá de mostrar un aviso de "Sin conexión".
  - Widget, CarPlay y Android Auto, que solo existen en la app nativa.
- **Anti-metas:**
  - Duplicar pantallas.
  - Que la app nativa pierda o cambie algo por la PWA.
  - Publicar una llave secreta en el sitio web.

## 3. Enfoques
- **A, elegido por el usuario:** compilar la misma app de Expo para web con expo-router. Las piezas nativas tienen su versión para web en archivos `.web.ts`/`.web.tsx`; la app nativa no cambia.
- **B, descartado:** hacer la PWA dentro de la web Next.js. Duplicaría todas las pantallas y rompería la paridad.

## 4. Diseño

### 4.1 Piezas con versión web (`*.web.ts(x)` junto a la nativa)

| Pieza | Nativa (sin cambios) | Web |
|---|---|---|
| `src/lib/almacen.ts` (sesión y datos) | `expo-secure-store` | `localStorage`, con la misma interfaz (incluida la fragmentada). |
| `src/lib/dispositivo.ts` (id de dispositivo) | id del teléfono | uuid generado una vez y guardado en `localStorage`. Si se borran los datos del navegador, cuenta como un dispositivo nuevo (comportamiento conocido). |
| `src/components/selector-fecha.tsx` | `@react-native-community/datetimepicker` | `<input type="datetime-local">` con el mismo estilo de campo. Respeta `minimo`. |
| Compartir pase (`app/qr/[id].tsx`) | captura de la tarjeta y hoja nativa | Genera la imagen de la tarjeta en el navegador y usa `navigator.share` con archivo cuando el navegador lo admite. Si no, comparte el enlace público del pase o descarga la imagen. |
| Vibración (`expo-haptics`) | vibra | No hace nada. |
| Pago y retorno (`pagar.tsx`, `expo-web-browser`) | sesión de regreso | Abre Stripe en la misma pestaña. Stripe regresa a la PWA en `/pagos?retorno=1`; desde ahí la app confirma. |
| Copiar enlace (`expo-clipboard`) | sí | sí (el portapapeles del navegador). |

Toda pantalla que use una pieza sin versión web debe tenerla antes de publicar. La verificación del §4.5 lo detecta.

### 4.2 Servidor (web Next.js)
- **CORS:** las rutas `/api/app/*` aceptan peticiones del origen de la PWA, configurado en `APP_WEB_ORIGIN` (por ejemplo `https://app.weadmi.com`; en local, el de `expo start --web`). Se responde a `OPTIONS` y se permiten los encabezados `Authorization`, `Content-Type`, `X-Device-Id`, `X-Device-Name` y `X-Idempotency-Key`. Los demás orígenes no reciben encabezados CORS.
- **Retorno del pago:** `retornoValido` acepta, además de `weadmi://` y `exp://`, URLs `https://` cuyo origen sea exactamente `APP_WEB_ORIGIN`.
- **Variable:** `APP_WEB_ORIGIN`, solo del servidor, documentada en `.env.example`.

### 4.3 PWA
- **Compilación:** `npx expo export -p web` produce un sitio estático en `mobile/dist`. La salida web de `app.json` queda en `"static"` o `"single"`, según lo que recomiende la versión 58 de Expo; usar la que funcione con expo-router en un hosting estático.
- **Manifiesto:** nombre "WEADMI Residentes", nombre corto "WEADMI", los íconos existentes de `assets/` en 192 y 512 px, `theme_color` y `background_color` del tema claro y `display: standalone`.
- **iPhone:** las meta etiquetas para la pantalla de inicio (`apple-touch-icon` y `apple-mobile-web-app-capable`). El área segura debe verse bien (notch y barra inferior).
- **Service worker mínimo:** solo para que el navegador ofrezca instalarla. No guarda datos sin conexión; si no hay red, muestra el aviso de la app.
- **Publicación:** un proyecto de hosting estático aparte, por ejemplo `app.weadmi.com` en Vercel, con `EXPO_PUBLIC_API_URL` apuntando al servidor de WEADMI. Todas las rutas sirven `index.html` como respaldo.

### 4.4 Ajustes de interfaz en navegador
- La barra de pestañas y el contenido respetan el área segura en Safari.
- No debe haber desplazamiento horizontal.
- Al abrir el teclado, los formularios (login, nuevo pase, agregar residente) no deben quedar tapados.
- Los botones grandes (aperturas) responden igual al toque.

### 4.5 Paridad (regla permanente)
- **Comprobación:** `npm run verificar:web` en `mobile/`, que corre `expo export -p web` y falla si la compilación web falla. Se suma a las verificaciones habituales (jest y tsc).
- **Pruebas:** las pruebas Jest existentes siguen corriendo con la plataforma nativa. Para cada pieza con versión web se agregan pruebas de esa versión.
- **Regla en `mobile/AGENTS.md`:** "Todo cambio debe funcionar en la app nativa y en la PWA. Si usas un módulo nativo nuevo, agrega su versión `.web` y corre `npm run verificar:web`."

## 5. Decisiones mías (corregibles)
- Dominio `app.weadmi.com` para la PWA.
- La PWA no tendrá notificaciones push ni uso sin conexión en el MVP.
- En web, el pago se abre en la misma pestaña y regresa a la PWA.
- Si el navegador no puede compartir la imagen del pase, se comparte el enlace público.

## 6. Pruebas
- **Jest:** versiones web de almacén, dispositivo, selector de fecha y compartir.
- **Vitest (servidor):** CORS (origen permitido y no permitido, `OPTIONS`) y `retornoValido` con el origen de la PWA.
- **Compilación:** `npm run verificar:web` sin errores.
- **Manual en local:** `expo start --web` en un navegador móvil (Chrome y Safari) contra el servidor local para recorrer login, apertura, pago con la tarjeta de prueba, crear y compartir un pase, y la instalación en la pantalla de inicio.
