# Pagos en línea con Stripe: plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development. **Modo sin commits:** el usuario hace todos los commits. Nunca uses `git add`, `git rm` ni `git commit`. Supabase solo en local, con `supabase migration up --local </dev/null`. Nunca uses `db reset`. Lee `node_modules/next/dist/docs` antes de escribir rutas o páginas de Next 16.

**Objetivo:** que el residente pague con tarjeta, desde la app, sus cuotas pendientes y vencidas por Stripe Checkout en la cuenta Standard conectada del fraccionamiento, y que el pago se registre automáticamente.

**Spec:** `docs/superpowers/specs/2026-11-27-pagos-stripe-design.md`, la autoridad. Léela completa.

## Restricciones globales
- **Solo tarjeta:** `payment_method_types: ['card']`. Moneda MXN.
- **Cobro directo** en la cuenta conectada (encabezado `Stripe-Account`), sin `application_fee`.
- **Llaves:** `STRIPE_SECRET_KEY` y `STRIPE_WEBHOOK_SECRET` solo en el servidor; nunca con `NEXT_PUBLIC_` ni en la app móvil.
- **Sesión:** `expires_at` de 35 minutos; de 1 a 24 cuotas; un solo intento abierto por cuota.
- **Comisión a cargo del residente:**
  - `total = ceil_centavos((importe + fijo × 1.16) / (1 − pct × 1.16))`.
  - Tarifa por omisión: pct 0.036 y fijo 3.00.
  - Etiqueta "Comisión por pago en línea".
  - Aviso "Incluye la comisión del procesador de pagos".
- **Método de pago:** "Tarjeta (en línea)".
- **Egreso:** "Comisión de pago en línea", solo cuando la comisión la absorbe el fraccionamiento.
- **Registro:** todo o nada en una RPC SQL; idempotente por intento. Cada pago se registra con el importe congelado de su cuota.
- **Textos:**
  - "Pagar en línea"
  - "Ya hay un pago en proceso para alguna de estas cuotas"
  - "Pago registrado"
  - "Estamos confirmando tu pago"
  - "Puedes volver a la app"

## Enfoque de revisión
1. Si el webhook llega dos veces, o la RPC se reintenta después de un fallo parcial, no se duplican pagos ni el intento queda en `revisar` por error.
2. Si una cuota se paga por otro medio mientras la sesión está abierta, el intento queda en `revisar` y no se crea un pago duplicado.
3. Un evento cuya `event.account` no coincide con la cuenta del intento se ignora.
4. Un residente no puede crear una sesión con cuotas de otro domicilio.
5. Una firma de webhook inválida recibe 400 y no hace nada.

---

### Task 1: Base de datos
**Archivos:** una migración nueva en `supabase/migrations/` (fecha posterior a la última), pruebas pgTAP en `supabase/tests/` y los tipos regenerados.

**Produce:**
- **Tabla `stripe_cuentas`:** con las columnas de la spec §4.1 y RLS según esa sección. El administrador solo puede cambiar `comision_a_cargo`; usar un trigger de candado de columnas como los existentes.
- **Ajuste de plataforma con la tarifa** (`stripe_pct`, `stripe_fijo`):
  - si existe una tabla de ajustes de plataforma, se reutiliza; si no, se crea `ajustes_plataforma`;
  - el super admin escribe y cualquier usuario autenticado lee.
- **Tabla `pagos_en_linea`:** según la spec §4.3, con la columna `cuotas jsonb`. RLS: el residente lee las de su domicilio y la gestión lee las de su fraccionamiento; no hay escritura con `authenticated`.
- **Columna `pagos.pago_en_linea_id`:** FK nullable.
- **Método de pago** "Tarjeta (en línea)".
- **RPC `registrar_pago_en_linea(p_intento_id bigint, p_payment_intent text) returns jsonb`**, `security definer`, solo para `service_role`:
  - toma el intento con `for update`; si ya está `pagado` o `revisar`, devuelve su estado sin hacer nada;
  - por cada cuota del intento:
    - si ya tiene un pago con este `pago_en_linea_id`, la omite;
    - si está pagada por otro medio, cancelada o su domicilio ya no existe, la anota en el detalle;
  - si hay anotadas, `estado = 'revisar'`, sin insertar nada;
  - si no:
    - inserta cada pago (importe congelado, método "Tarjeta (en línea)", `user_id` del intento, `fecha_pago` = hoy en America/Mexico_City, `recibo` con la misma forma que `registrarPagoCuota` más `stripe.payment_intent`);
    - marca la cuota como Pagado;
    - si la comisión la absorbe el fraccionamiento, inserta el egreso "Comisión de pago en línea" por `total × pct × 1.16 + fijo × 1.16`, redondeado a centavos. Revisa cómo se registran los egresos en `movimientos` o en sus conceptos; crea el concepto si no existe;
    - `estado = 'pagado'`;
  - devuelve `{ estado, pagos: [...] }`.
  - Para el recibo, copia la lógica de los campos de `src/features/pagos/actions.ts:registrarPagoCuota`. Si el recibo necesita datos que no están en SQL, la RPC puede recibir `p_recibos jsonb` armado en TypeScript; decide cuál es más limpio y documéntalo.
- **Pruebas pgTAP:**
  - idempotencia;
  - pagada por otro medio → `revisar`;
  - egreso solo cuando la comisión es del fraccionamiento;
  - RLS de las tablas;
  - el administrador no puede cambiar `cuenta_id`.

### Task 2: Stripe en el servidor, cálculo y rutas de la app
**Archivos:**
- `npm i stripe`.
- `src/lib/stripe/cliente.ts` (`'server-only'`).
- `src/features/pagos-en-linea/{calculo,servicio}.ts` y sus pruebas.
- Las rutas `src/app/api/app/domicilios/[id]/pagos/opciones/route.ts` (`GET`) y `…/pagos/sesion/route.ts` (`POST`).

**Produce:**
- `calcularCobro(importe, tarifa, aCargo) → { importe, comision, total }`, en centavos enteros.
- `GET opciones` → `{ disponible, comision_a_cargo, tarifa: { pct, fijo }, cuotas: [{ id, concepto, periodo, importe, vencida }] }`.
- `POST sesion` con `{ cuota_ids }` → `{ url, expira }`, según la spec §4.3, incluida la reutilización con `sessions.retrieve`.

**Pruebas:**
- el cálculo: los dos casos de comisión y el redondeo;
- la ruta `sesion`:
  - pertenencia del residente;
  - cuotas ajenas, pagadas o canceladas;
  - 0 o 25 cuotas;
  - sin cuenta conectada o con `cobros_habilitados` en falso;
  - intento abierto con las mismas cuotas → misma URL;
  - intento abierto con otras cuotas → mensaje de error;
  - los parámetros que se envían a Stripe (`card`, `Stripe-Account`, `expires_at`, `metadata`, líneas).

  Simula el cliente de Stripe.

### Task 3: Webhook y páginas de retorno
**Archivos:**
- `src/app/api/stripe/webhook/route.ts` y `src/features/pagos-en-linea/webhook.ts`, con sus pruebas.
- Las páginas públicas `src/app/pago/exito/page.tsx` y `src/app/pago/cancelado/page.tsx`.
- El proxy: agrega `/pago/` y `/api/stripe/webhook` como rutas públicas.

**Pasos:**
- Verifica la firma con `stripe.webhooks.constructEvent` sobre el cuerpo crudo.
- `checkout.session.completed` con `payment_status = 'paid'`: busca el intento por `metadata.intento_id`, comprueba que `event.account` sea igual a `cuenta_id` y llama a la RPC.
- Después, sin bloquear la respuesta: recalcula los permisos y dispara la sincronización del fraccionamiento, como `recalcularPermisosTrasPago`, y revalida las rutas.
- `checkout.session.expired`: el intento pasa a `expirado`.
- `account.updated`: actualiza `cobros_habilitados`.
- Responde 200 a los eventos que no se manejan.
- Las páginas de retorno muestran "Puedes volver a la app" y el botón "Volver a WEADMI" con `weadmi://pagos`.
- **Pruebas:** los cinco puntos del Enfoque de revisión y los tres eventos.

### Task 4: Web (consola y administración)
**Archivos:**
- Las acciones y el componente de la sección "Pagos en línea" en el detalle del fraccionamiento de la consola.
- La opción de comisión en la configuración del administrador (por ejemplo, junto a las reglas de cobro).
- La tarifa en los ajustes de plataforma del super admin.
- El aviso de los intentos en `revisar`.

**Pasos:**
- **Consola:**
  - estado: Sin conectar / Pendiente de completar / Activa;
  - "Conectar Stripe" o "Generar enlace de alta": crea la cuenta Standard (`country: 'MX'`) si no existe, genera el `accountLinks.create` con `return_url` y `refresh_url` hacia esa misma pantalla, y permite abrir o copiar el enlace;
  - al volver, consulta `accounts.retrieve` para refrescar `cobros_habilitados`;
  - "Desconectar" con confirmación;
  - selector de quién paga la comisión.
- **Administrador del fraccionamiento:** ve el estado (solo lectura) y elige quién paga la comisión.
- **Super admin:** edita la tarifa (pct y fijo) en los ajustes de plataforma.
- **Aviso:** en la lista de pagos o en el dashboard del fraccionamiento, "Pagos en línea por revisar" con el detalle y la referencia del `payment_intent`.
- **Pruebas** de las acciones (con Stripe simulado) y de los componentes.

### Task 5: App móvil
**Archivos:**
- `mobile/app/pagar.tsx`, `mobile/src/lib/pagos-en-linea.ts` y sus pruebas.
- El botón en `mobile/app/(tabs)/index.tsx`.
- La ruta del deep link `weadmi://pagos`.

**Pasos:**
- Instala `npx expo install expo-web-browser` si falta.
- El botón **"Pagar en línea"** en Inicio aparece si `opciones.disponible` y hay cuotas.
- La pantalla:
  - casillas, todas marcadas por omisión;
  - importe, comisión con su aviso si aplica, y total;
  - **"Pagar $X"** crea la sesión y abre `WebBrowser.openBrowserAsync(url)`;
  - **"Copiar enlace"** con `expo-clipboard`.
- Al cerrar el navegador o al llegar por el deep link: recarga las opciones y el estado. Si las cuotas ya están pagadas, muestra "Pago registrado"; si no, "Estamos confirmando tu pago" y reintenta hasta 5 veces cada 3 s.
- **Pruebas:** selección y total; el aviso de comisión; abrir y copiar; la confirmación.

### Task 6: Verificación
- Corre las suites web y móvil, `tsc` en las dos y `supabase test db`.
- Agrega a `docs/integraciones/` una guía de configuración de Stripe: variables de entorno, el webhook de Connect y `stripe listen --forward-connect-to`.
- **Con las llaves de prueba del usuario:** conectar una cuenta de prueba, pagar con `4242` y comprobar el registro.
