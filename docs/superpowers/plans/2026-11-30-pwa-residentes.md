# PWA de residentes: plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development. **Modo sin commits:** nunca uses `git add`, `git rm` ni `git commit`. Antes de tocar Expo, lee `mobile/AGENTS.md` y la documentación de la versión 58 de Expo (https://docs.expo.dev/versions/v58.0.0/ y https://docs.expo.dev/llms.txt). Las dependencias se instalan solo con `npx expo install`. Antes de tocar rutas, lee la documentación de Next 16 en `node_modules/next/dist/docs`.

**Objetivo:** que la misma app de `mobile/` se compile como PWA instalable y tenga exactamente las mismas funciones que la app nativa.

**Spec (autoridad):** `docs/superpowers/specs/2026-11-30-pwa-residentes-design.md`

## Restricciones globales
- La app nativa no cambia de comportamiento. Las versiones web van en archivos `*.web.ts`/`*.web.tsx` junto a la nativa, o con `Platform.OS === 'web'` solo cuando un archivo aparte no tenga sentido.
- `APP_WEB_ORIGIN` es una variable solo del servidor. En la PWA no hay ninguna llave secreta.
- CORS: solo para el origen exacto de `APP_WEB_ORIGIN`. Encabezados permitidos: `Authorization`, `Content-Type`, `X-Device-Id`, `X-Device-Name` y `X-Idempotency-Key`.
- Manifiesto: nombre "WEADMI Residentes", nombre corto "WEADMI", `display: standalone`.
- Todo el texto de la interfaz va en español.

## Enfoque de revisión
1. La app nativa compila y pasan sus 177 pruebas sin cambios de comportamiento.
2. Un origen distinto de `APP_WEB_ORIGIN` no recibe encabezados CORS.
3. En web, la sesión sobrevive a recargar la página y el id de dispositivo es estable.
4. En web, después de pagar, el residente vuelve a la PWA y se confirma el pago.
5. `npm run verificar:web` falla si una pantalla importa un módulo nativo que no tenga versión web.

---

### Task 1: Servidor — CORS y retorno de pago para la PWA
**Archivos:**
- El CORS de `/api/app/*`: en el proxy, en un helper que usen las rutas o en `next.config`; elige lo más limpio para Next 16.
- `src/features/pagos-en-linea/retorno.ts` y su prueba.
- `.env.example`.

**Pasos:**
- Responder a `OPTIONS` y agregar encabezados CORS solo si `Origin === APP_WEB_ORIGIN`.
- `retornoValido`: aceptar además URLs `https://` con el mismo origen exacto que `APP_WEB_ORIGIN`. Sin la variable, no se acepta ninguna `https`.
- Pruebas: origen permitido, origen no permitido, `OPTIONS`, ningún cambio sin la variable, y que `retornoValido` acepte `https://app.weadmi.com/pagos?retorno=1` solo si coincide con `APP_WEB_ORIGIN`.

### Task 2: App — piezas con versión web y verificación de paridad
**Archivos (en `mobile/`):**
- `src/lib/almacen.web.ts`, `src/lib/dispositivo.web.ts`, `src/components/selector-fecha.web.tsx`.
- Compartir pase y vibración (`app/qr/[id].tsx`, `src/components/boton-acceso.tsx`) con su versión web.
- Pago en `app/pagar.tsx`: en web abre Stripe en la misma pestaña con `retorno = window.location.origin + '/pagos?retorno=1'`; la ruta `/pagos` ya resuelve el retorno.
- `package.json`: script `verificar:web` (`expo export -p web --output-dir dist-web-verificacion` o equivalente, borrando la salida al terminar).
- `mobile/AGENTS.md`: agregar la regla de paridad de la spec §4.5.
- Pruebas Jest de cada versión web, simulando la plataforma web donde haga falta.

**Pasos:**
- Revisar con `grep` cada módulo nativo que use la app y asegurarse de que en web haya versión o de que el módulo funcione en web según la documentación de Expo 58.
- Correr `npm run verificar:web` sin errores.

### Task 3: Empaquetado PWA y verificación en navegador
**Archivos:** `mobile/app.json` (sección web), `mobile/public/` (manifiesto, service worker y los íconos que hagan falta) y la plantilla HTML de expo-router (`app/+html.tsx` si aplica en Expo 58), con las meta etiquetas para iPhone y el registro del service worker.

**Pasos:**
- Configurar la salida web de forma que funcione en un hosting estático, con respaldo a `index.html` para todas las rutas, y documentarlo.
- Manifiesto, íconos de 192 y 512, `theme_color` y `background_color`.
- Service worker mínimo para que se pueda instalar, sin guardar datos.
- Probar con Playwright en un viewport de iPhone contra `expo start --web` y el servidor local, con `APP_WEB_ORIGIN` igual al origen de Expo web:
  - que cargue el login;
  - que se pueda iniciar sesión con un residente de prueba (pídele la contraseña al controlador si no está documentada; no la cambies);
  - que se vean Inicio y Visitas;
  - que no haya desplazamiento horizontal;
  - que el manifiesto se sirva.
- Agregar a `docs/integraciones/` una guía de publicación de la PWA: comando de compilación, hosting, `EXPO_PUBLIC_API_URL`, `APP_WEB_ORIGIN` y dominio.
