# Publicación de la PWA de residentes

La app de residentes (`mobile/`) también se publica como PWA en un hosting estático aparte (p. ej. `app.weadmi.com` en Vercel). La app nativa no cambia.

## Compilación

```bash
cd mobile
EXPO_PUBLIC_API_URL=https://<servidor-weadmi> \
EXPO_PUBLIC_SUPABASE_URL=https://<proyecto>.supabase.co \
EXPO_PUBLIC_SUPABASE_ANON_KEY=<publishable key> \
npx expo export -p web
```

- Salida: `mobile/dist/` (sitio estático). `app.json` usa `web.output: "single"`: un solo `index.html` y el enrutamiento ocurre en el navegador (expo-router).
- Las variables `EXPO_PUBLIC_*` se incrustan al compilar: hay que recompilar si cambian. Ninguna es secreta (no pongas aquí llaves de servidor).
- `mobile/public/` se copia tal cual: `index.html` (plantilla con meta etiquetas de iPhone y registro del service worker), `manifest.json`, `sw.js` e íconos (`icono-192.png`, `icono-512.png`, `apple-touch-icon.png`).

## Hosting

- Servir `mobile/dist/` como sitio estático con **respaldo a `index.html` para todas las rutas** (p. ej. `/qr/123`, `/pagos?retorno=1`). En Vercel, `vercel.json`:

  ```json
  { "rewrites": [{ "source": "/((?!_expo/|assets/|.*\\..*).*)", "destination": "/index.html" }] }
  ```

  En Netlify: `/* /index.html 200` en `_redirects`.
- HTTPS obligatorio (service worker e instalación).
- `sw.js` debe servirse desde la raíz y sin caché larga (`Cache-Control: no-cache`); no guarda datos sin conexión, solo habilita la instalación.

## Servidor WEADMI

- `APP_WEB_ORIGIN` (solo servidor) = origen exacto de la PWA, sin barra final: `https://app.weadmi.com`. Habilita CORS en `/api/app/*` para ese origen y acepta el retorno de pago `https://app.weadmi.com/pagos?retorno=1`.
- `EXPO_PUBLIC_API_URL` de la PWA apunta a ese servidor.

## Dominio

1. Crear el proyecto de hosting (raíz `mobile`, comando de compilación de arriba, salida `dist`).
2. Agregar el dominio `app.weadmi.com` y el registro DNS que indique el hosting (CNAME).
3. Poner `APP_WEB_ORIGIN=https://app.weadmi.com` en el servidor y redeplegar.
4. Probar en iPhone (Safari → Compartir → Agregar a inicio): inicio de sesión, Visitas y un pago de prueba.
