# Enlace público del pase QR: plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development. **Modo sin commits:** el usuario hace todos los commits. Nunca uses `git add`, `git rm` ni `git commit`. Supabase solo en local, con `supabase migration up --local </dev/null`. Nunca uses `db reset`.

**Objetivo:** que el residente copie desde la app una URL corta (`https://weadmi.com/p/{token}`) que abra el pase en una página pública.

**Spec:** `docs/superpowers/specs/2026-11-27-qr-enlace-publico-design.md`

## Restricciones globales
- **Token:** 16 caracteres base62 generados con `crypto.randomBytes` o `crypto.getRandomValues`. Un solo token por `qr_id`, que se reutiliza.
- **`qr_enlaces`:** RLS activado, sin políticas; solo se usa con service-role.
- **URL base:** se toma de `PUBLIC_SITE_URL`, variable solo del servidor. Si no está definida, se usa el origen de la petición.
- **Textos:**
  - "Este pase ya no está disponible"
  - "No se pudo cargar el pase, intenta de nuevo más tarde"
  - "El pase ya venció"
  - "Enlace copiado"
  - "Copiar enlace"
- **La página pública no muestra** nombres de residentes, teléfonos ni ids.

## Enfoque de revisión
1. Un token inexistente o con formato raro muestra "no disponible", sin error 500.
2. Si el QR se revocó en access-core por otro medio y el enlace todavía existe en WEADMI, la página dice "no disponible".
3. Un residente que pide el enlace de un QR de otro domicilio recibe 403.
4. Pedir el enlace dos veces devuelve la misma URL.
5. La página pública no exige sesión: el proxy de autenticación no la redirige al login.

---

### Task 1: Tabla, ruta del enlace y limpieza al revocar
**Archivos:**
- Crear:
  - `supabase/migrations/20261201090000_qr_enlaces.sql`;
  - `src/features/qr/enlaces.ts` y su prueba;
  - `src/app/api/app/domicilios/[id]/qr/[qrId]/enlace/route.ts`.
- Modificar:
  - `src/features/qr/servicio.ts`: al revocar, borrar la fila de `qr_enlaces`;
  - los tipos generados en `src/lib/supabase/database.types.ts`;
  - `.env.example`, si existe, con `PUBLIC_SITE_URL`.

**Produce:**
- `obtenerOCrearEnlace(admin, { domicilioId, fraccionamientoId, qrId }): Promise<string>`, que devuelve el token.
- `buscarEnlace(admin, token): Promise<{ qr_id, domicilio_id, fraccionamiento_id } | null>`.
- `POST …/enlace` → `{ url }`.

**Pasos:**
- [ ] Migración: crear la tabla según el §1 del spec, con la FK compuesta y `on delete cascade`, e índice único en `qr_id`. Aplicarla y regenerar los tipos.
- [ ] `POST …/enlace`, con el mismo patrón que el `DELETE` de `servicio.ts`:
  - pertenencia del residente;
  - instalación y titular del domicilio;
  - `obtenerQr` para revisar que el `holder_id` sea el titular (si no, 403) y que no esté vencido (si `status` es `expired` o `valid_until` es menor o igual que ahora, 409 "El pase ya venció");
  - errores de access-core como en las otras rutas.
- [ ] Probar:
  - el token es nuevo y después se reutiliza;
  - pase ajeno → 403;
  - pase vencido → 409;
  - 404 de access-core → 404;
  - la URL usa `PUBLIC_SITE_URL` o, si no existe, el origen de la petición;
  - al revocar se borra el enlace.
- [ ] Correr `npx vitest run` y `npx tsc --noEmit`.

### Task 2: Página pública `/p/[token]`
**Archivos:**
- Crear `src/app/p/[token]/page.tsx`, componentes en `src/features/qr/components/pase-publico.tsx` y sus pruebas.
- Modificar el proxy de autenticación (`src/proxy.ts` o donde esté la lógica de rutas públicas) para que `/p/` sea pública.

**Usa:** `buscarEnlace` de la Task 1 y `obtenerQr` de `src/lib/access-core`.

**Pasos:**
- [ ] Leer en `node_modules/next/dist/docs` cómo se hacen las páginas dinámicas, `metadata` y `robots` en Next 16.
- [ ] Hacer la página:
  - validar el formato del token con `^[A-Za-z0-9]{16}$`;
  - buscar el enlace;
  - leer la instalación del fraccionamiento y el titular del domicilio;
  - llamar a `obtenerQr` y verificar el titular y la vigencia;
  - mostrar los estados del spec.
- [ ] Dibujar el QR como SVG en el servidor. Si `qrcode` no está, agregarlo; si ya hay una librería parecida, reutilizarla.
- [ ] Tarjeta clara, con el mismo diseño que la app (ver `mobile/app/qr/[id].tsx`): banda azul con el nombre, QR con esquinas, Desde/Hasta en `es-MX` con la zona de America/Mexico_City, usos y estado, domicilio y fraccionamiento, y el logo de WEADMI que ya hay en `public/`. Debe verse bien en un celular.
- [ ] `metadata`: título "Pase de visita — WEADMI" y `robots: { index: false, follow: false }`. Sin caché.
- [ ] Probar:
  - token con formato inválido;
  - token inexistente;
  - 404 de access-core;
  - pase vencido;
  - titular distinto;
  - pase válido: aparecen el nombre, el domicilio y el SVG del QR;
  - el proxy no redirige `/p/x`.
- [ ] Correr `npx vitest run` y `npx tsc --noEmit`.

### Task 3: Botón "Copiar enlace" en la app
**Archivos:** `mobile/app/qr/[id].tsx`, `mobile/src/lib/qr.ts` y sus pruebas.

**Pasos:**
- [ ] Instalar con `cd mobile && npx expo install expo-clipboard` y agregar su mock de Jest.
- [ ] En `mobile/src/lib/qr.ts`, agregar `enlaceQr(domicilioId, qrId): Promise<{ url: string }>` → `POST /api/app/domicilios/{id}/qr/{qrId}/enlace`.
- [ ] Debajo de "Compartir", agregar un botón secundario con el ícono `Link` y el texto "Copiar enlace":
  - copia la URL con `Clipboard.setStringAsync` y muestra "Enlace copiado" durante unos segundos;
  - si hay un error, muestra el mensaje con `mensajeQr`;
  - no aparece si `pase.status === 'expired'`.
- [ ] Probar: copia y muestra el aviso; no aparece con el pase vencido; ante un error muestra el mensaje.
- [ ] Correr `npx jest` y `npx tsc --noEmit` en `mobile/`.
