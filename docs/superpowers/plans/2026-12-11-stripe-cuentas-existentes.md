# Conectar cuentas de Stripe existentes — Plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans, tarea por tarea. **Modo sin commits:** nunca uses `git add`, `git rm` ni `git commit`. Supabase solo en local, con `supabase migration up --local </dev/null`. Nunca uses `db reset` ni corras comandos contra el proyecto remoto vinculado (`--linked`). Regenera los tipos de la base. Antes de tocar rutas o acciones, lee `node_modules/next/dist/docs`. Los archivos `'use server'` solo exportan funciones async. La interfaz va en español. No toques `mobile/`.

**Objetivo:** vincular por OAuth de Connect una cuenta de Stripe existente, además de crear una nueva. Debe funcionar desde la consola, con una invitación por enlace y desde el panel del administrador cuando todavía no hay cuenta. Una cuenta vinculada puede compartirse entre fraccionamientos.

**Arquitectura:**
- Una migración agrega `origen` y quita el `unique` de `stripe_cuentas`. También crea `stripe_invitaciones` y una RPC para que el administrador inserte su propia fila.
- Un módulo `oauth.ts` firma y verifica el `state` y arma la URL de autorización.
- Una ruta `/api/stripe/oauth/callback` canjea el código una sola vez, valida la cuenta y guarda la fila.
- Se agregan acciones de servidor para la consola y el administrador, una página pública de invitación, la desconexión con revocación y el evento `account.application.deauthorized` en el webhook.

**Tecnologías:** Next.js 16 (App Router), Supabase (RLS, pgTAP), `stripe` (Node), Vitest y Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-11-stripe-cuentas-existentes-design.md`

## Restricciones globales
- **Variables solo de servidor:** `STRIPE_CONNECT_CLIENT_ID` y `STRIPE_OAUTH_STATE_SECRET`. Nunca con prefijo `NEXT_PUBLIC_`.
- **Autorización:** `https://connect.stripe.com/oauth/authorize?response_type=code&client_id=…&scope=read_write&state=…&redirect_uri=…`
- **`redirect_uri`:** `${basePublica(origen)}/api/stripe/oauth/callback`. Usa `basePublica` de `cuentas-stripe.ts`.
- **Vencimientos:** el `state` vence en 30 minutos y la invitación en 7 días. Al generar una invitación nueva se invalida la anterior del mismo fraccionamiento.
- **Cookie del nonce:** `stripe_oauth_nonce`, con `httpOnly`, `SameSite=Lax`, `secure` fuera de localhost, `path=/api/stripe/oauth` y `maxAge` de 1800.
- **`origen` de `stripe_cuentas`:** `'creada' | 'vinculada'`.
- **Origen del flujo dentro del `state`:** `'consola' | 'admin' | 'invitacion'`.
- **Validación de la cuenta:** `country === 'MX'` y `default_currency === 'mxn'`.
- **Mensajes exactos:**
  - `MSG_CUENTA_CREADA_OTRO` = "Esta cuenta ya está conectada a WEADMI como cuenta propia de otro fraccionamiento."
  - `MSG_CUENTA_NO_MX` = "La cuenta de Stripe debe ser de México y cobrar en pesos."
  - `MSG_INVITACION_INVALIDA` = "El enlace venció o ya se usó. Pide uno nuevo a la administración."
  - `MSG_OAUTH_CANCELADO` = "Se canceló la conexión con Stripe."
  - `MSG_CUENTA_CONECTADA` = "Cuenta de Stripe conectada."
  - `MSG_YA_CONECTADO` = "Este fraccionamiento ya tiene una cuenta de Stripe conectada."
- **Migración nueva:** `20261211090000_stripe_cuentas_existentes.sql`.
- **Las pruebas no hacen llamadas de red:** Stripe se simula con funciones inyectadas, siguiendo el patrón de `DependenciasWebhook`.

## Enfoque de revisión
1. **Doble clic o recarga en la ruta de regreso con el mismo `code`:** debe haber un solo canje, y el segundo intento redirige con un aviso, sin llamar a Stripe. *(Task 3)*
2. **Un administrador llama a la acción con el id de otro fraccionamiento, o cuando ya hay cuenta:** se rechaza en el servidor y en la RPC. *(Tasks 1 y 4)*
3. **Una invitación reemplazada se abre después de generar otra:** muestra `MSG_INVITACION_INVALIDA`. *(Tasks 1 y 5)*
4. **Desconectar una cuenta vinculada que otro fraccionamiento usa:** no revoca. Si es la última fila, sí revoca. *(Task 6)*
5. **Una cuenta que no es de MX después de canjear el código:** se revoca el permiso solo si no hay otra fila vinculada con esa cuenta, y no se guarda nada. *(Task 3)*

---

### Task 1: Migración, tipos y pgTAP

**Archivos:**
- Crear: `supabase/migrations/20261211090000_stripe_cuentas_existentes.sql`
- Crear: `supabase/tests/database/113-stripe-cuentas-existentes.test.sql`
- Modificar: `src/types/database.ts` (se regenera)

**Interfaces:**
- **Produce:**
  - `stripe_cuentas.origen text not null default 'creada'`, con check `('creada','vinculada')`;
  - el índice `stripe_cuentas_cuenta_id_idx` (no único) y el índice parcial único `stripe_cuentas_creada_key on (cuenta_id) where origen = 'creada'`;
  - la tabla `stripe_invitaciones`, con `id bigint identity`, `fraccionamiento_id` (FK con cascade), `token_hash text unique not null`, `creada_por uuid`, `expira_at timestamptz not null`, `usada_at timestamptz` y `created_at`;
  - el índice parcial único `stripe_invitaciones_vigente_key on (fraccionamiento_id) where usada_at is null`, de modo que al generar una nueva la anterior se marca como usada;
  - RPC `public.vincular_cuenta_stripe_admin(p_cuenta_id text, p_cobros boolean) returns void`, con `security definer`, `search_path=''` y grant solo a `authenticated`.

- [ ] **Step 1: Escribir las pruebas pgTAP** (sin depender de datos existentes; crear los fraccionamientos y usuarios dentro de la prueba):
  - `throws_ok` al insertar una segunda fila `creada` con la misma `cuenta_id`;
  - `throws_ok` al insertar una fila `vinculada` con la `cuenta_id` de una fila `creada`, usando un trigger `private.fn_stripe_cuentas_origen` que lanza un error;
  - `lives_ok` con dos filas `vinculada` iguales en fraccionamientos distintos;
  - un administrador ve 0 filas de `stripe_invitaciones`; el super admin sí las ve;
  - con sesión de administrador: la RPC en su fraccionamiento sin cuenta inserta `origen='vinculada'`; una segunda llamada lanza `MSG_YA_CONECTADO`; un usuario con rol `vigilancia` o `residente` recibe 42501.
- [ ] **Step 2:** Ejecuta `supabase test db --local </dev/null` y confirma que la prueba 113 falla.
- [ ] **Step 3:** Escribe la migración.
  - La RPC usa `private.fraccionamiento_actual()` y `private.tiene_rol(array['administrador'])`. Si ya existe una fila del fraccionamiento, lanza `raise exception` con el texto de `MSG_YA_CONECTADO`. Inserta con `origen='vinculada'`.
  - Agrega `revoke all` en la tabla nueva, `grant` a `service_role` y la política `select` solo para `private.es_super_admin()`.
- [ ] **Step 4:** Corre `supabase migration up --local </dev/null && supabase test db --local </dev/null`. Debe pasar todo.
- [ ] **Step 5:** Regenera los tipos con `supabase gen types typescript --local > src/types/database.ts </dev/null` y confirma que `npx tsc --noEmit` no marca errores.

### Task 2: Módulo OAuth (`state`, URL y canje)

**Archivos:**
- Crear: `src/features/pagos-en-linea/oauth.ts` y `oauth.test.ts`
- Modificar: `src/features/pagos-en-linea/cuentas.ts` (agregar los mensajes de las Restricciones globales)
- Modificar: `.env.example`, `docs/integraciones/stripe-configuracion.md` y `docs/integraciones/despliegue-preproduccion.md`

**Interfaces:**
- **Produce:**
  - `type OrigenOAuth = 'consola' | 'admin' | 'invitacion'`
  - `type EstadoOAuth = { fid: number; origen: OrigenOAuth; nonce: string; invitacionId?: number; exp: number }`
  - `firmarEstado(e: Omit<EstadoOAuth,'exp'>, ahora?: number): string`, que codifica en base64url el payload más un HMAC-SHA256 con `STRIPE_OAUTH_STATE_SECRET`.
  - `verificarEstado(state: string, ahora?: number): EstadoOAuth | null`, que devuelve `null` si la firma está alterada, el `state` venció o el formato es inválido. Compara con `timingSafeEqual`.
  - `urlAutorizacion(state: string, redirectUri: string): string`
  - `const COOKIE_NONCE = 'stripe_oauth_nonce'`
  - `hashToken(token: string): string`, que calcula el sha256 en hex.
  - `nuevoToken(): string`, con 32 bytes en base64url.
  - `iniciarOAuth(fid: number, origen: OrigenOAuth, invitacionId?: number): Promise<string>`, que genera el nonce, pone la cookie con `cookies()` y devuelve la URL de autorización.
  - `configOAuth(): { clientId: string; secreto: string }`, que lanza un error claro si falta alguna variable.

- [ ] **Step 1: Escribir las pruebas:**
  - el `state` firma y verifica sin perder datos;
  - un `state` alterado en un carácter devuelve `null`;
  - con `ahora` mayor a 30 minutos devuelve `null`;
  - `urlAutorizacion` contiene `response_type=code`, `scope=read_write`, `client_id` y el `redirect_uri` codificado;
  - `hashToken` es determinista.
- [ ] **Step 2:** Ejecuta `npx vitest run src/features/pagos-en-linea/oauth.test.ts` y confirma que falla.
- [ ] **Step 3:** Implementa el módulo, marcado como `server-only`, y documenta las dos variables y los pasos en Stripe de la spec §4.5.
- [ ] **Step 4:** Vuelve a ejecutar la misma prueba. Debe pasar.

### Task 3: Ruta de regreso de OAuth

**Archivos:**
- Crear: `src/features/pagos-en-linea/vinculacion.ts` y `vinculacion.test.ts`, con la lógica pura y las dependencias inyectadas.
- Crear: `src/app/api/stripe/oauth/callback/route.ts`, solo como adaptador.

**Interfaces:**
- **Consume:** `verificarEstado`, `COOKIE_NONCE` y `configOAuth` (Task 2), y la tabla `stripe_invitaciones` (Task 1).
- **Produce:**
  - `type DependenciasVinculacion = { admin: () => SupabaseClient<Database>; canjear: (code: string) => Promise<string>; leerCuenta: (id: string) => Promise<{ country: string | null; default_currency: string | null; charges_enabled: boolean }>; revocar: (id: string) => Promise<void> }`
  - `procesarRegreso(params: { code?: string; error?: string; state?: string; cookieNonce?: string }, deps: DependenciasVinculacion): Promise<{ destino: OrigenOAuth | null; fid: number | null; codigo: 'conectada' | 'cancelado' | 'invalido' | 'no_mx' | 'creada_otro' | 'ya_conectado'; ok: boolean }>`
  - `destinoRedireccion(r): string`:
    - consola → `/admin/fraccionamientos/{fid}?tab=cobro&stripe=oauth`
    - admin → `/configuracion?tab=pagos&stripe=oauth`
    - invitacion → `/stripe/conectar/resultado`
    - En todos los casos agrega `&ok=1|0&msg=<código>`. Los códigos posibles son `conectada`, `cancelado`, `invalido`, `no_mx`, `creada_otro` y `ya_conectado`; la página traduce cada código a su mensaje.

- [ ] **Step 1: Escribir las pruebas de `procesarRegreso`**, con el orden de la spec §4.3:
  - **`error=access_denied`:** `ok:false` con el código `cancelado`, sin canje.
  - **`state` inválido**, o con un `nonce` distinto de `cookieNonce` en los orígenes consola o admin: `invalido`, sin canje.
  - **Invitación:** debe estar vigente. El candado es `update stripe_invitaciones set usada_at=now() where id=… and usada_at is null and expira_at>now()`. Si actualiza 0 filas, da `invalido` sin canje.
  - **Consola o admin:** el candado es una fila de nonce consumido. Elegí reutilizar `stripe_invitaciones` con `token_hash = hashToken(nonce)` y `usada_at` lleno. Una segunda llamada con el mismo nonce viola el índice único de `token_hash`, da `invalido` y **no canjea**.
  - **Fraccionamiento que ya tiene fila:** `ya_conectado`, sin canje.
  - **Cuenta que no es de MX:** `revocar` se llama solo si no existe otra fila `vinculada` con esa cuenta, y no se inserta nada.
  - **Cuenta con fila `creada` en otro fraccionamiento:** `creada_otro`, sin revocar.
  - **Éxito:** inserta `{ fraccionamiento_id, cuenta_id, origen:'vinculada', cobros_habilitados }` y devuelve el código `conectada`.
- [ ] **Step 2:** Ejecuta las pruebas y confirma que fallan.
- [ ] **Step 3:** Implementa la lógica.
  - La ruta lee `searchParams` y la cookie, arma las dependencias reales: `stripe.oauth.token({ grant_type:'authorization_code', code })` y toma `stripe_user_id`; `stripe.accounts.retrieve`; `stripe.oauth.deauthorize({ client_id, stripe_user_id })`.
  - Borra la cookie y responde con `NextResponse.redirect` según `destinoRedireccion`.
  - Corre en el runtime de Node.
  - Para la consola, después de guardar llama a `revalidatePath`.
- [ ] **Step 4:** Vuelve a ejecutar las pruebas y confirma que `npx tsc --noEmit` no marca errores.

### Task 4: Acciones de consola y administrador

**Archivos:**
- Modificar: `src/features/pagos-en-linea/cuentas-actions.ts` y `cuentas-actions.test.ts`

**Interfaces:**
- **Consume:** `iniciarOAuth`, `nuevoToken` y `hashToken` (Task 2), y la RPC de la Task 1.
- **Produce** (todas `async` y en un archivo `'use server'`):
  - `conectarCuentaExistenteConsola(fid: number): Promise<ActionResult<{ url: string }>>`, con super admin estricto y `origen='consola'`.
  - `generarInvitacionStripe(fid: number): Promise<ActionResult<{ url: string; expira: string }>>`, con super admin estricto. Marca `usada_at` en la invitación vigente anterior, inserta la nueva con `expira_at = now + 7 días` y devuelve `${base}/stripe/conectar/${token}`.
  - `conectarCuentaExistenteAdmin(): Promise<ActionResult<{ url: string }>>`, con `runAction(['administrador'])`. El fraccionamiento sale de `getTenantContext()`. Si ya hay fila, falla con `MSG_YA_CONECTADO`. Usa `origen='admin'`.
  - `crearCuentaAdmin(): Promise<ActionResult<{ url: string }>>`, con `runAction(['administrador'])`. Solo si no hay fila, o si hay una `creada` con `cobros_habilitados=false` (continuar alta). Reutiliza la lógica de `generarEnlaceAltaStripe`, extraída a una función interna compartida. La inserción la hace el cliente admin del servidor, después de validar el rol y el fraccionamiento. En este caso no se usa la RPC, porque la fila es `creada`. Los enlaces de alta regresan a `/configuracion?tab=pagos`.
  - `generarEnlaceAltaStripe` marca `origen='creada'` explícitamente.

- [ ] **Step 1: Escribir las pruebas:**
  - el administrador con cuenta existente recibe `MSG_YA_CONECTADO` en `conectarCuentaExistenteAdmin`;
  - el administrador con una cuenta `vinculada` recibe un rechazo en `crearCuentaAdmin`;
  - con una `creada` pendiente, `crearCuentaAdmin` devuelve una URL de alta y no crea otra cuenta;
  - `generarInvitacionStripe` invalida la anterior y devuelve una URL con el token;
  - un no super admin recibe un rechazo en las acciones de consola.
- [ ] **Step 2:** Ejecuta las pruebas y confirma que fallan.
- [ ] **Step 3:** Implementa las acciones.
- [ ] **Step 4:** Vuelve a ejecutar las pruebas. Deben pasar.

### Task 5: Interfaz (panel, consola, configuración e invitación)

**Archivos:**
- Modificar: `src/features/pagos-en-linea/components/pagos-en-linea-panel.tsx` y su prueba
- Modificar: `src/app/admin/fraccionamientos/[id]/page.tsx` y `src/app/(app)/configuracion/page.tsx`
- Crear: `src/app/stripe/conectar/[token]/page.tsx`, `src/app/stripe/conectar/resultado/page.tsx` y `src/features/pagos-en-linea/components/invitacion-stripe.tsx`
- Verificar en `src/proxy.ts` (o el middleware equivalente) que `/stripe/conectar/*` sea una ruta pública.

**Interfaces:**
- **Consume:** las acciones de la Task 4 y los códigos `msg` de la Task 3.
- **Cambios al panel:**
  - `AccionesStripeConsola` suma `conectarExistente` y `generarInvitacion`;
  - nueva prop `accionesAdmin?: { conectarExistente: () => Promise<ActionResult<{url:string}>>; crearCuenta: () => Promise<ActionResult<{url:string}>> }`;
  - nueva prop `origen: 'creada' | 'vinculada' | null`.

- [ ] **Step 1: Escribir las pruebas del panel:**
  - **Consola sin conectar:** muestra los botones "Crear cuenta nueva", "Conectar cuenta existente" y "Enlace para el dueño de la cuenta". Este último muestra la URL con un botón de copiar y el texto "Vence el {fecha}".
  - **Administrador `sin_conectar`:** muestra "Conectar mi cuenta de Stripe" y "Crear cuenta nueva".
  - **Administrador con una `creada` pendiente:** solo "Continuar alta".
  - **Administrador con cuenta activa o vinculada:** ningún botón.
  - Al dar clic en un botón de OAuth se hace `window.location.assign(url)`.
- [ ] **Step 2:** Ejecuta las pruebas y confirma que fallan.
- [ ] **Step 3:** Implementa la interfaz.
  - **Página de invitación (servidor):**
    - busca por `hashToken(token)` con el cliente admin;
    - si es inválida, vencida o usada, muestra `MSG_INVITACION_INVALIDA`; si el fraccionamiento ya tiene cuenta, muestra `MSG_YA_CONECTADO`;
    - si todo está bien, muestra el nombre del fraccionamiento y un botón "Conectar con Stripe";
    - el botón llama a una acción de servidor pública que vuelve a validar el token y ejecuta `iniciarOAuth(fid,'invitacion',id)`.
  - **Página de resultado:** traduce `msg` a su mensaje.
  - **Configuración y consola:** con `?stripe=oauth&msg=…` muestran un toast una sola vez.
- [ ] **Step 4:** Ejecuta las pruebas, `npx tsc --noEmit` y `npx eslint` sobre los archivos tocados.

### Task 6: Desconectar con revocación y webhook

**Archivos:**
- Modificar: `src/features/pagos-en-linea/cuentas-actions.ts` (`desconectarStripe`) y `webhook.ts`, más sus pruebas.

**Interfaces:**
- **Consume:** `configOAuth` (Task 2).

- [ ] **Step 1: Escribir las pruebas:**
  - **Desconectar una cuenta `vinculada` con otra fila de la misma cuenta:** borra la fila y no llama a `deauthorize`.
  - **Desconectar la última fila `vinculada`:** llama a `deauthorize({ client_id, stripe_user_id })`. Si Stripe responde que ya no estaba autorizada, la fila se borra igual.
  - **Desconectar una cuenta `creada`:** no hace llamadas a Stripe.
  - **Webhook `account.application.deauthorized`** (con `evento.account = 'acct_X'`): borra todas las filas `vinculada` de `acct_X` y deja intactas las `creada`.
- [ ] **Step 2:** Ejecuta las pruebas y confirma que fallan.
- [ ] **Step 3:** Implementa los cambios. Primero se borra la fila; después se cuentan las filas restantes y, si quedan 0, se revoca.
- [ ] **Step 4:** Ejecuta `npx vitest run src/features/pagos-en-linea`. Debe pasar todo.

### Task 7: Verificación completa
- [ ] Ejecuta `npx vitest run`, `npx tsc --noEmit`, `npx eslint src` y `supabase test db --local </dev/null`. Todo debe pasar.
- [ ] Haz una prueba manual en local con Stripe en modo test y una cuenta de prueba existente. Cubre tres caminos: conectar desde la consola, conectar con una invitación y conectar desde el administrador. Revisa también el caso de dos fraccionamientos con la misma cuenta y la desconexión de uno de ellos.
  - Si no está configurado `STRIPE_CONNECT_CLIENT_ID`, anota en el reporte que la prueba manual queda pendiente.
