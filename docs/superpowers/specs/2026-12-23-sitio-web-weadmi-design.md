# Sitio web de WEADMI (weadmi.com) — Diseño

## Intención
Hoy `weadmi.com` no muestra nada; la plataforma vive en los subdominios. Se quiere un **sitio publicitario** dirigido a **administradoras y comités de fraccionamientos**, cuyo único objetivo es que **pidan una demo por WhatsApp**. El sitio debe dar a conocer lo que la plataforma ya hace: medios de acceso, pagos con Stripe y en efectivo, recibos automáticos y la app de residentes.

## Metas, no metas y anti-metas
- **Metas:**
  - una página de ventas clara y rápida en `weadmi.com` y `www.weadmi.com`;
  - un botón "Pedir demo por WhatsApp" siempre a la mano.
- **No metas:**
  - precios (se cotiza según el fraccionamiento);
  - formularios o captura de datos;
  - blog;
  - acceso de residentes. A lo más, un enlace discreto "¿Ya usas WEADMI? Entra" hacia `app.weadmi.com`.
- **Anti-metas:**
  - prometer funciones que la plataforma no tiene;
  - mostrar datos reales de residentes o fraccionamientos en capturas;
  - que un problema del sitio afecte al sistema en producción, o al revés.

## Enfoques
- **Elegido (por el usuario): Astro, sitio estático en la VPS.** Se compila en el workflow de GitHub y Caddy lo sirve desde la imagen `weadmi-web`, igual que la PWA. Rápido y bueno para SEO, sin servidor ni memoria extra en la VPS.
- **Descartado: HTML a mano.** Es difícil de mantener al crecer y no optimiza imágenes.
- **Descartado: ruta pública dentro de Next.js.** Ataría la publicidad a los despliegues de producción.

## Diseño
- **Código:** carpeta `sitio/` en el repositorio, con proyecto Astro propio y sus propias dependencias.
- **Despliegue:**
  - `deploy/vps/Dockerfile.web` agrega una etapa que compila `sitio/` y copia el resultado a `/srv/sitio`. Su contexto de build pasa a ser la raíz del repositorio.
  - El `Caddyfile` agrega `weadmi.com` (variable `DOMINIO_SITIO`), y `www.weadmi.com` redirige a la raíz.
  - DNS: registros A `@` y `www` hacia la VPS.
- **Contenido** (una sola página, en este orden):
  1. **Encabezado:** logo, enlaces a las secciones y el botón "Pedir demo".
  2. **Portada:** el mensaje principal (administración, cobranza y acceso en un solo lugar), el botón de demo y capturas del panel y la app.
  3. **Medios de acceso:** tarjeta, control, teléfono, PIN, QR para visitas y apertura remota desde la app, sincronizados con el control de acceso.
  4. **Cobranza:**
     - cuotas y recargos automáticos;
     - pago con tarjeta (Stripe), efectivo y transferencia;
     - recibos automáticos;
     - el acceso se pausa por adeudo.
  5. **App de residentes** (iPhone, Android y web): abrir accesos, PIN, QR para visitas, cuotas, pagar, recibos, historial y residentes del domicilio.
  6. **Para la administración:** modo caseta, reportes, carga masiva y varios fraccionamientos.
  7. **Cómo empezamos:** demo, configuración y arranque. Es una secuencia real, así que va numerada.
  8. **Preguntas frecuentes,** incluida "¿Cuánto cuesta?": se cotiza según el fraccionamiento.
  9. **Pie:** otra vez el botón de demo, el aviso de privacidad y la liga para residentes.
- **WhatsApp:** enlace `https://wa.me/<número>?text=<mensaje>` con el texto "Hola, me interesa una demo de WEADMI para mi fraccionamiento." En celular, además, un botón flotante. El número vive en una sola constante: por ahora `+52 614 137 0316` (número personal del usuario; se cambiará por uno de WhatsApp Business).
- **Identidad:** paleta, Inter y logos de `docs/marca/identidad.md` y `public/brand/`.
- **SEO y compartir:**
  - título, descripción, imagen Open Graph, favicon y `sitemap.xml`;
  - `lang="es-MX"`.
- **Aviso de privacidad:** página `/privacidad` con un texto básico. El sitio no recaba datos; las conversaciones de WhatsApp las atiende WEADMI.

## Decisiones mías (corregibles)
- Las capturas salen del sistema con datos de ejemplo, nunca con datos reales.
- Los textos de venta los escribo yo y el usuario los revisa antes de publicar.
- Sin analítica por ahora. Si se quiere medir visitas después, conviene Plausible o similar, sin cookies.
- La dirección visual se decide al construir, con la guía de marca como base y sin plantillas genéricas.

## Lo que falta del usuario
- Revisar los textos.
- Los registros DNS `@` y `www`.

## Pruebas
- **Build de Astro sin errores** y revisión visual en móvil y escritorio.
- **Enlace de WhatsApp:** que se arme con el número y el mensaje codificados.
- **Caddy:** `weadmi.com` responde 200, `www` redirige y los otros subdominios siguen igual.
