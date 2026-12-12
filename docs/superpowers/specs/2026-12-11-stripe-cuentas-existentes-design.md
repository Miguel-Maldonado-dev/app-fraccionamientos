# Conectar cuentas de Stripe existentes — Diseño

## 1. Intención
Hoy, para usar pagos en línea, WEADMI siempre crea una cuenta nueva de Stripe y el dueño completa el alta. Hay fraccionamientos y administradoras que ya cobran con Stripe y no quieren abrir otra cuenta ni repetir datos fiscales y bancarios. También se piensa ofrecer una cuenta de Stripe de WEADMI a los fraccionamientos que no tengan cuenta o no quieran crearla. Ese modelo necesita que una sola cuenta atienda a varios fraccionamientos.

Objetivo: además de crear una cuenta nueva, poder **vincular una cuenta de Stripe existente** por OAuth de Connect. El super admin puede enviar un enlace al dueño de la cuenta, y el administrador del fraccionamiento puede conectarla él mismo mientras no haya cuenta. Una cuenta vinculada puede compartirse entre varios fraccionamientos.

## 2. Metas, no metas y anti-metas
- **Metas:**
  - El super admin genera desde la consola un enlace de conexión para enviar.
  - El administrador conecta la cuenta (vinculándola o creando una nueva) desde Configuración, solo mientras el fraccionamiento no tenga cuenta.
  - Una cuenta vinculada por OAuth puede quedar ligada a varios fraccionamientos.
  - Desconectar y revocar funcionan bien con cuentas compartidas.
- **No metas:**
  - Cambiar los cobros, la comisión, el egreso, la conciliación o la app móvil.
  - Separar los depósitos bancarios por fraccionamiento.
  - Pasar las cuentas que ya existen de un tipo a otro.
- **Anti-metas:**
  - Ligar una cuenta al fraccionamiento equivocado. Por ejemplo, usar el enlace de otro fraccionamiento, repetir o adivinar el `state`, o que un administrador ligue un fraccionamiento ajeno.
  - Revocar el permiso de una cuenta que otro fraccionamiento sigue usando.
  - Reutilizar en otro fraccionamiento una cuenta **creada** por WEADMI.
  - Que el administrador pueda desconectar o cambiar una cuenta ya ligada.

## 3. Enfoques
- **Elegido:** OAuth de Connect (`connect.stripe.com/oauth/authorize`, `response_type=code`, `scope=read_write`). Stripe lo sigue ofreciendo para acceder a cuentas existentes y es el único método para esto.
- **Descartado:** solo crear cuentas, que es lo que hay hoy. No resuelve a quien ya tiene cuenta, ni la cuenta compartida de WEADMI.
- **Descartado:** pedir la llave secreta de la cuenta del fraccionamiento. Es inseguro y Stripe no lo permite para plataformas.
- **Quién autoriza (decidido por el usuario):** el super admin genera un enlace para enviar, y el administrador también puede conectar mientras no haya cuenta.
- **Cuentas compartidas (decidido por el usuario):** se permiten solo para las cuentas vinculadas.

## 4. Diseño

### 4.1 Datos (migración nueva)
- `stripe_cuentas`:
  - quitar el `unique` de `cuenta_id` y dejar un índice normal;
  - agregar `origen text not null default 'creada' check (origen in ('creada','vinculada'))`. Las filas actuales quedan como `creada`.
  - **Regla:** una cuenta con `origen='creada'` no puede aparecer en otra fila, y una misma `cuenta_id` no puede tener filas `creada` y `vinculada` a la vez. Se aplica con un trigger o un índice parcial único sobre `cuenta_id where origen='creada'`, más una validación en el servidor.
- Nueva tabla `stripe_invitaciones`:
  - columnas: `id`, `fraccionamiento_id` (FK con cascade), `token_hash` (único), `creada_por`, `expira_at` (7 días), `usada_at`, `created_at`;
  - una sola invitación vigente por fraccionamiento: al generar otra, la anterior se invalida;
  - RLS solo para super admin; el servidor usa service role cuando valida un token;
  - en la tabla solo se guarda el hash del token.
- Tipos regenerados.

### 4.2 `state` de OAuth
- Es un valor firmado con HMAC usando un secreto del servidor (`STRIPE_OAUTH_STATE_SECRET`). Contiene `fraccionamiento_id`, el origen (`consola`, `admin` o `invitacion`), un `nonce` y la fecha de vencimiento (30 min).
- El `nonce` también va en una cookie `httpOnly` y `SameSite=Lax`. Si el `state` no coincide con la cookie, la vinculación se rechaza.
- En el flujo de invitación no hay sesión de WEADMI. Ahí el `state` lleva el id de la invitación, y la ruta de regreso exige que esa invitación siga vigente y sin usar.

### 4.3 Flujos
- **Consola (super admin estricto, como hoy):** la tarjeta de Stripe muestra:
  - "Crear cuenta nueva" (el flujo actual);
  - "Conectar cuenta existente", que lleva a la autorización de Stripe desde la sesión actual;
  - "Enlace para el dueño de la cuenta", que genera la invitación y muestra la URL `/{base}/stripe/conectar/{token}` con botón de copiar y su fecha de vencimiento.
- **Invitación** (`/stripe/conectar/[token]`, página pública):
  - muestra el nombre del fraccionamiento y el botón "Conectar con Stripe";
  - si el token no sirve, por vencido, usado o reemplazado, lo explica y pide un enlace nuevo a la administración de WEADMI;
  - si el fraccionamiento ya tiene cuenta, avisa que ya está conectado.
- **Administrador** (Configuración → Pagos en línea):
  - Sin fila en `stripe_cuentas`: muestra "Conectar mi cuenta de Stripe" (OAuth) y "Crear cuenta nueva" (el flujo actual de creación y alta).
  - Con una cuenta `creada` que aún no puede cobrar: muestra "Continuar alta", que genera un nuevo enlace de alta.
  - Con una cuenta activa o vinculada: muestra solo el estado.
  - Las acciones con permiso de administrador comprueban en el servidor que el fraccionamiento sea el suyo y que todavía no tenga cuenta. Las políticas de RLS o una RPC `security definer` deben dejarle insertar solo bajo esas condiciones.
- **Regreso de OAuth** (`/api/stripe/oauth/callback`):
  1. Si viene `error`, por ejemplo porque el usuario canceló, regresa al origen con un aviso.
  2. Valida el `state`, y también la cookie o la invitación.
  3. Toma un candado contra doble uso antes de llamar a Stripe. Por ejemplo, marca la invitación como usada con un `update … where usada_at is null`, o guarda el `nonce` como consumido. Esto es necesario porque Stripe revoca la conexión si el mismo `code` se canjea dos veces.
  4. Canjea el código con `stripe.oauth.token({ grant_type: 'authorization_code', code })` y obtiene `stripe_user_id`.
  5. Valida la cuenta con `accounts.retrieve`: país `MX` y moneda por defecto `mxn`. Si la cuenta tiene `origen='creada'` en otra fila, la rechaza.
  6. Inserta o actualiza `stripe_cuentas` con `origen='vinculada'` y `cobros_habilitados = charges_enabled`.
  7. Si la validación falla después de canjear el código, revoca el permiso con `oauth.deauthorize`, **salvo** que esa cuenta ya esté vinculada a otro fraccionamiento.
  8. Redirige según el origen: a la consola `?tab=cobro`, a `/configuracion` o a la página de la invitación con el resultado.
- **Desconectar** (super admin):
  - borra la fila;
  - si es `vinculada` y ningún otro fraccionamiento usa esa cuenta, llama a `oauth.deauthorize({ client_id, stripe_user_id })`; si otros la usan, solo borra la fila;
  - las cuentas `creada` se quedan como hoy, sin tocar Stripe.
- **Webhook:** agrega `account.application.deauthorized` y borra todas las filas `vinculada` con esa `cuenta_id`. `account.updated` ya actualiza por `cuenta_id`, así que cubre las cuentas compartidas.

### 4.4 Mensajes (español)
- "Esta cuenta ya está conectada a WEADMI como cuenta propia de otro fraccionamiento." (cuando tiene origen `creada`)
- "La cuenta de Stripe debe ser de México y cobrar en pesos."
- "El enlace venció o ya se usó. Pide uno nuevo a la administración."
- "Se canceló la conexión con Stripe."
- Éxito: "Cuenta de Stripe conectada."

### 4.5 Configuración
- Variables solo de servidor: `STRIPE_CONNECT_CLIENT_ID` y `STRIPE_OAUTH_STATE_SECRET`. Se documentan en `.env.example`, `docs/integraciones/stripe-configuracion.md` y `despliegue-preproduccion.md`.
- En Stripe:
  - activar OAuth en la configuración de Connect;
  - registrar las URL de regreso: local, `weadmi-dev.vercel.app` y producción;
  - suscribir el webhook a `account.application.deauthorized`.

## 5. Notas para el negocio
- La cuenta de WEADMI para fraccionamientos sin cuenta propia debe ser **otra cuenta de Stripe**, no la de la plataforma, y se vincula por OAuth como cualquier otra.
- Cobrar en una cuenta propia por cuenta de terceros debe validarse con Stripe y con asesoría fiscal y legal antes de usarse en producción. Esa validación queda fuera de este desarrollo.
- Con una cuenta compartida, los depósitos al banco llegan juntos. Cada cobro conserva en sus metadatos el fraccionamiento y el intento.

## 6. Decisiones mías (corregibles)
- La invitación vence en 7 días y al generar otra se invalida la anterior.
- El administrador también puede crear una cuenta nueva y continuar un alta pendiente, pero no desconectar.
- Si el usuario cancela en Stripe, solo se muestra un aviso y no se guarda nada.
- El `state` vence en 30 minutos.

## 7. Pruebas
- **Vitest:**
  - firma y verificación del `state`: alterado, vencido o sin la cookie correspondiente;
  - la ruta de regreso: éxito, `error` de Stripe, código usado dos veces sin un segundo canje, cuenta que no es de MX, cuenta `creada` ligada a otro fraccionamiento, y revocación si falla la validación pero no cuando la cuenta está compartida;
  - invitación vigente, vencida, usada y reemplazada;
  - acciones del administrador cuando ya hay cuenta (rechazo) y con un fraccionamiento ajeno;
  - desconectar una cuenta vinculada compartida (sin revocar) y una única (con revocación);
  - el evento `account.application.deauthorized` en el webhook;
  - los botones del panel según el rol y el estado.
- **pgTAP:**
  - RLS de `stripe_invitaciones`;
  - el administrador inserta solo en su fraccionamiento y solo si no hay cuenta;
  - la regla de unicidad para las cuentas `creada` y la cuenta compartida permitida para `vinculada`.
