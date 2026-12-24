# Sitio web de WEADMI — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Publicar en `weadmi.com` una página de ventas estática (Astro) que lleve a pedir una demo por WhatsApp. La sirve el Caddy de la VPS.

**Architecture:** El proyecto Astro vive en `sitio/` con sus propias dependencias. `deploy/vps/Dockerfile.web` agrega una etapa que lo compila y copia `dist/` a `/srv/sitio` dentro de la imagen `weadmi-web`. El `Caddyfile` sirve `DOMINIO_SITIO` y redirige `www`.

**Tech Stack:** Astro 7.5.3, @astrojs/sitemap 3.7.8, CSS propio (sin framework), Inter (Google Fonts o `@fontsource/inter`), `node:test` para la única lógica (el enlace de WhatsApp).

**Spec:** `docs/superpowers/specs/2026-12-23-sitio-web-weadmi-design.md`

## Global Constraints
- **Modo sin commits:** nunca `git add`, `git commit` ni nada que cambie el índice; el usuario hace los commits.
- **Idioma:** todo el texto visible en español de México, con `lang="es-MX"`.
- **Precios:** no se muestran. La pregunta "¿Cuánto cuesta?" responde que se cotiza según el fraccionamiento.
- **Sin formularios, sin cookies y sin analítica.**
- **WhatsApp:** número `526141370316` en una sola constante. Mensaje exacto: "Hola, me interesa una demo de WEADMI para mi fraccionamiento."
- **Identidad:** paleta y tipografía de `docs/marca/identidad.md`: `#087BE8` primario, `#071F49` marino, `#00C7C7` aqua, `#F5F8FC` fondo, `#172536` texto, Inter. Logos de `public/brand/` (copiar, no mover).
- **Funciones mencionadas:** solo las que la plataforma tiene (lista en la sección Contenido del spec). Nada inventado ni anunciado como "próximamente".
- **Capturas:** solo con datos de ejemplo; nunca datos reales de producción ni de preproducción.
- **Diseño visual:** aplicar el skill `frontend-design`, evitando plantillas genéricas.

## Review Focus
1. **Celular angosto (360 px):** sin scroll horizontal; el botón flotante de WhatsApp no tapa el contenido ni el pie.
2. **Enlace de WhatsApp:** el mensaje va codificado en la URL (acentos y espacios) y abre bien en `wa.me` desde iPhone y Android.
3. **Sin JavaScript:** la página se lee completa y todos los botones son enlaces normales.
4. **Rutas de Caddy:** `weadmi.com/privacidad` (sin `.html`) responde 200; una ruta inexistente da el 404 del sitio, no el `index.html` de la PWA.
5. **Los otros subdominios** siguen funcionando igual después de cambiar el `Caddyfile` y el `Dockerfile.web`.

---

### Task 1: Proyecto Astro y enlace de WhatsApp

**Files:**
- Create: `sitio/package.json`, `sitio/astro.config.mjs`, `sitio/tsconfig.json`, `sitio/.gitignore`, `sitio/src/lib/whatsapp.ts`, `sitio/src/lib/whatsapp.test.ts`

**Interfaces:**
- Produces:
  - `WHATSAPP_NUMERO: string` (`'526141370316'`);
  - `MENSAJE_DEMO: string`;
  - `enlaceWhatsApp(mensaje?: string): string`, que devuelve `https://wa.me/526141370316?text=<encodeURIComponent(mensaje)>` y por omisión usa `MENSAJE_DEMO`.

- [ ] **Step 1:** Crea el proyecto con dependencias exactas: `astro@7.5.3` y `@astrojs/sitemap@3.7.8`. Scripts: `dev`, `build`, `preview`, `test` (`node --test --experimental-strip-types src/lib/*.test.ts`). En `astro.config.mjs`: `site: 'https://weadmi.com'` y la integración sitemap.
- [ ] **Step 2:** Escribe la prueba `whatsapp.test.ts` (`node:test`):
  - `enlaceWhatsApp()` es igual a `'https://wa.me/526141370316?text=' + encodeURIComponent('Hola, me interesa una demo de WEADMI para mi fraccionamiento.')`;
  - con un mensaje propio, la URL contiene `encodeURIComponent` de ese mensaje y ningún espacio sin codificar.
- [ ] **Step 3:** Corre `npm test` en `sitio/`. Resultado esperado: FAIL (no existe el módulo).
- [ ] **Step 4:** Implementa `whatsapp.ts`.
- [ ] **Step 5:** Corre `npm test`. Resultado esperado: PASS.

### Task 2: Página de ventas y aviso de privacidad

**Files:**
- Create: `sitio/src/layouts/Base.astro`, `sitio/src/pages/index.astro`, `sitio/src/pages/privacidad.astro`, `sitio/src/pages/404.astro`, `sitio/src/components/*.astro` (un componente por sección), `sitio/src/styles/global.css`, `sitio/public/` (favicon desde `public/brand/weadmi-isotipo-v2.png`, logos e imagen OG de 1200×630)

**Interfaces:**
- Consumes: `enlaceWhatsApp()` y `MENSAJE_DEMO` (Task 1).

- [ ] **Step 1:** Antes de escribir CSS, carga el skill `frontend-design` y define la dirección visual: tokens, tipografía y layout, partiendo de los tokens de marca.
- [ ] **Step 2:** Escribe `Base.astro`:
  - `lang="es-MX"`;
  - título "WEADMI — Administración y control de acceso para fraccionamientos";
  - meta description;
  - etiquetas Open Graph y Twitter con `og:image` absoluta `https://weadmi.com/og.png`;
  - favicon y `theme-color` `#071F49`.
- [ ] **Step 3:** Escribe `index.astro` con las secciones en el orden del spec:
  1. encabezado;
  2. portada;
  3. medios de acceso;
  4. cobranza;
  5. app de residentes;
  6. para la administración;
  7. cómo empezamos, numerado del 1 al 3;
  8. preguntas frecuentes, con `<details>`;
  9. pie.

  Cada botón de demo es un `<a href={enlaceWhatsApp()} target="_blank" rel="noopener">`. En pantallas de menos de 768 px va además un botón flotante de WhatsApp, con margen para no tapar el pie. El pie incluye la liga "¿Ya usas WEADMI? Entra" a `https://app.weadmi.com` y la liga a `/privacidad`.
- [ ] **Step 4:** Escribe `privacidad.astro`: identidad del responsable (WEADMI), que el sitio no recaba datos personales ni usa cookies, y que los datos compartidos por WhatsApp se usan solo para atender la solicitud de demo.
- [ ] **Step 5:** Escribe `404.astro`, con un enlace al inicio.
- [ ] **Step 6:** Corre `npm run build` en `sitio/`. Resultado esperado: termina sin errores y genera `dist/index.html`, `dist/privacidad/index.html`, `dist/404.html` y `dist/sitemap-index.xml`.
- [ ] **Step 7:** Corre `grep -c "wa.me/526141370316" dist/index.html`. Resultado esperado: 2 o más.
- [ ] **Step 8:** Abre `npm run preview` y revisa la página a 360, 768 y 1280 px de ancho: sin scroll horizontal y con el botón flotante sin tapar el pie. Desactiva JavaScript y comprueba que todo se lea.

### Task 3: Capturas con datos de ejemplo

**Files:**
- Create: `sitio/src/assets/capturas/` (panel de cobranza, lista de domicilios, inicio de la app, recibo)

- [ ] **Step 1:** Levanta la plataforma en local (Supabase local con `</dev/null`, sin `db reset`). Crea un fraccionamiento de ejemplo ("Residencial Las Palmas") con domicilios, cuotas y pagos ficticios.
- [ ] **Step 2:** Toma las capturas: de la web en navegador de escritorio y de la PWA en un viewport de celular de 390×844. Que ningún nombre, teléfono ni correo sea real.
- [ ] **Step 3:** Usa las capturas en la portada y en la sección de la app con `<Image>` de `astro:assets` (genera WebP). Agrega `alt` descriptivos.
- [ ] **Step 4:** Corre `npm run build`. Resultado esperado: sin errores, con las imágenes en WebP dentro de `dist/_astro/`.

### Task 4: Publicación en la VPS

**Files:**
- Modify:
  - `deploy/vps/Dockerfile.web`: contexto en la raíz del repo, con una etapa `sitio` además de `pwa`;
  - `deploy/vps/compose.yml`: el `context` de `web` pasa a `../..`, y se agrega `DOMINIO_SITIO`;
  - `.github/workflows/imagenes-vps.yml`: el paso "PWA + Caddy" usa `context: .`;
  - `deploy/vps/Caddyfile`;
  - `deploy/vps/.env.example`;
  - `docs/integraciones/despliegue-vps.md`;
  - `.dockerignore`, que hoy excluye `mobile` y `deploy`.
- Create: `deploy/vps/Dockerfile.web.dockerignore`, un ignore específico para esta imagen, que incluya `mobile/`, `sitio/` y `deploy/vps/` y excluya los `node_modules`.

- [ ] **Step 1:** En `Dockerfile.web`:
  - la etapa `pwa` copia desde `mobile/`;
  - la etapa nueva `sitio` (`node:24-slim`) corre `npm ci && npm run build` en `sitio/`;
  - la imagen final copia `/srv/pwa` y `/srv/sitio`.
- [ ] **Step 2:** En el `Caddyfile`:
  - un bloque `{$DOMINIO_SITIO}` con `root * /srv/sitio`, `encode`, caché larga para `/_astro/*`, `try_files {path} {path}/index.html` y `handle_errors` 404 con `rewrite * /404.html` + `file_server`;
  - un bloque `www.{$DOMINIO_SITIO}` con `redir https://{$DOMINIO_SITIO}{uri} permanent`.
- [ ] **Step 3:** Agrega `DOMINIO_SITIO=weadmi.com` a `.env.example`, al `environment` de `web` y a la guía, junto con los registros DNS A `@` y `www` hacia `189.49.110.21`.
- [ ] **Step 4:** Verifica:
  - `docker compose -f deploy/vps/compose.yml --env-file <env de prueba> build web` termina bien;
  - `caddy validate` sobre el `Caddyfile` responde "Valid configuration".
- [ ] **Step 5:** Prueba local del contenedor `web` con `DOMINIO_SITIO=:8082` y la PWA en otro puerto:
  - `/` → 200;
  - `/privacidad` → 200;
  - `/no-existe` → 404 con el HTML del sitio;
  - la PWA sigue respondiendo `/` y `/domicilio` → 200.
- [ ] **Step 6:** Copia la guía actualizada a la VPS con `rsync deploy` (sin `.env`), agrega `DOMINIO_SITIO=weadmi.com` al `.env` de la VPS y **no despliegues** hasta que el usuario cree los registros DNS y haga push a `main`.
