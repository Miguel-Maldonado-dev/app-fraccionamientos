# Pagos en línea con Stripe desde la app móvil — Diseño

## 1. Intención
Hoy el residente paga por fuera (en efectivo o por transferencia) y el administrador o el tesorero registra el pago a mano en la web. Queremos que el residente pague sus cuotas con tarjeta desde la app, con un enlace de pago, y que el pago quede registrado solo: recibo, movimiento de ingreso, cuota pagada y acceso recalculado. El dinero llega directo a la cuenta de Stripe de cada fraccionamiento.

## 2. Metas, no metas y anti-metas
- **Metas:**
  - El residente elige una o varias cuotas pendientes o vencidas y paga en una página de pago de Stripe. El enlace se puede abrir en la app o copiar para que otra persona pague.
  - El pago se registra automáticamente cuando Stripe lo confirma.
  - Cada fraccionamiento conecta su propia cuenta de Stripe. Mientras no lo haga, no hay pago en línea.
  - Cada fraccionamiento elige quién paga la comisión de Stripe: el fraccionamiento o el residente.
- **No metas:**
  - OXXO, SPEI u otros métodos: **solo tarjeta**, porque los pagos que tardan en confirmarse traen problemas.
  - Comisión de WEADMI: **no la hay**.
  - Cuenta de WEADMI como respaldo para fraccionamientos sin cuenta.
  - Pagos extra (como una tarjeta de acceso) y pagos parciales.
  - Facturas CFDI.
  - Pago dentro de la app con el SDK nativo de Stripe.
  - Devoluciones desde WEADMI: el fraccionamiento las hace en su panel de Stripe.
- **Anti-metas:**
  - registrar dos veces un pago;
  - cobrar una cuota ya pagada sin marcarla para devolución;
  - que WEADMI reciba dinero o responda por contracargos;
  - que la llave secreta de Stripe llegue a la app;
  - cobrar un importe distinto al que se le mostró al residente.

## 3. Enfoques
- **A, elegido por el usuario:** cuentas Standard de Stripe Connect con cobro directo en la cuenta del fraccionamiento, usando Stripe Checkout. WEADMI nunca toca el dinero; los contracargos y las devoluciones son del fraccionamiento.
- **B, descartado:** cuentas Express con cobro de WEADMI y transferencia al fraccionamiento. WEADMI quedaría como vendedor y respondería por contracargos.
- **C, descartado por ahora:** el formulario nativo de Stripe dentro de la app. No hay enlace para compartir y requiere el SDK nativo. Se puede sumar después sobre esta misma base.
- **Respaldo con la cuenta de WEADMI, descartado:** implica ingresos ajenos ante el SAT, contracargos y conciliación manual.

## 4. Diseño

### 4.1 Configuración y conexión del fraccionamiento
- **Plataforma:** WEADMI tiene una cuenta de Stripe con Connect activado. Sus variables de entorno, solo del servidor, son:
  - `STRIPE_SECRET_KEY`;
  - `STRIPE_WEBHOOK_SECRET`, del webhook de Connect;
  - `PUBLIC_SITE_URL`, que ya existe.
- **Tabla `stripe_cuentas`** (una por fraccionamiento), con `fraccionamiento_id` como PK y FK:
  - `cuenta_id` (el `acct_…`);
  - `cobros_habilitados` (bool, refleja `charges_enabled`);
  - `comision_a_cargo` (`'fraccionamiento' | 'residente'`, por omisión `'fraccionamiento'`);
  - `updated_at`.
- **RLS:**
  - El super admin lee y escribe todo.
  - El administrador del fraccionamiento lee la suya y solo puede cambiar `comision_a_cargo`.
  - Los demás roles no ven la tabla.
- **Conexión:**
  - En la consola, en el detalle del fraccionamiento, una sección "Pagos en línea" muestra el estado (Sin conectar / Pendiente de completar / Activa) y el botón **"Conectar Stripe"**.
  - Solo se conectan **cuentas nuevas** (decisión del usuario); no se vinculan cuentas de Stripe existentes, por lo que no hay OAuth.
  - El botón crea la cuenta Standard (`accounts.create({ type: 'standard', country: 'MX' })`) si no existe y genera un enlace de alta (`accountLinks.create`) para abrir o copiar y dárselo al administrador.
  - Al regresar, y con el webhook `account.updated`, se actualiza `cobros_habilitados`.
  - El enlace de alta caduca rápido y es de un solo uso: el botón lo regenera cada vez.
  - También hay "Desconectar", que borra la fila; no toca la cuenta de Stripe.
- **Quién paga la comisión:**
  - El administrador del fraccionamiento la elige en su configuración (pantalla de reglas de cobro o similar).
  - El super admin la ve y la cambia en la misma sección de la consola.
- **Tarifa de Stripe:** es un ajuste de plataforma editable por el super admin. Hoy: 3.6 % + $3.00 MXN, más 16 % de IVA sobre la comisión. Se guarda en una tabla de ajustes de plataforma (o en la que ya exista).

### 4.2 Cálculo del cobro
- `importe` = suma de `importe_cuota` de las cuotas elegidas. Ya incluye el recargo y el descuento calculados.
- **Si la comisión es del fraccionamiento:**
  - `total` = `importe`.
  - No hay línea de comisión.
- **Si la comisión es del residente:**
  - `total` = redondear hacia arriba a centavos `(importe + fijo × 1.16) / (1 − pct × 1.16)`.
  - `comision` = `total − importe`.
  - Se agrega la línea "Comisión por pago en línea".
  - Antes de pagar, se muestra en la app con el aviso: "Incluye la comisión del procesador de pagos".
- **Diferencias de tarifa:** las tarjetas extranjeras y Amex cuestan más que la tarifa configurada; esa diferencia la absorbe el fraccionamiento (aceptado por el usuario).
- **Checkout:**
  - Va en MXN.
  - Lleva una línea por cuota (concepto y periodo) y la línea de comisión si aplica.

### 4.3 Sesión de pago (enlace)
- **Ruta de la app** `POST /api/app/domicilios/{id}/pagos/sesion` con `{ cuota_ids: number[] }` → `{ url, expira }`. Valida:
  - que el residente pertenezca al domicilio, como en las demás rutas `/api/app`;
  - que el fraccionamiento tenga una cuenta con `cobros_habilitados`;
  - que cada cuota sea de ese domicilio, que esté pendiente o vencida (ni pagada ni cancelada) y que no tenga otro intento de pago abierto;
  - entre 1 y 24 cuotas.
- **Sesión en la cuenta conectada** (encabezado `Stripe-Account`):
  - `mode: 'payment'`;
  - `payment_method_types: ['card']`;
  - `expires_at` dentro de 35 minutos (Stripe exige al menos 30);
  - `success_url` y `cancel_url` hacia `PUBLIC_SITE_URL/pago/{resultado}` (páginas simples que dicen "Puedes volver a la app") con el deep link `weadmi://pagos`;
  - `metadata`: `intento_id`;
  - `client_reference_id`: `intento_id`;
  - llave de idempotencia: `intento_id`.
- **Tabla `pagos_en_linea`** (los intentos):
  - `id`, `fraccionamiento_id`, `domicilio_id`, `user_id`;
  - `cuotas jsonb`: `[{ cuota_id, importe }]`, con el importe congelado al crear la sesión;
  - `importe`, `comision`, `total`;
  - `cuenta_id`, `sesion_id`, `payment_intent_id`;
  - `estado`: `abierto`, `pagado`, `expirado`, `revisar`;
  - `created_at`, `pagado_at`;
  - `detalle` (texto, para casos a revisar).
  - **RLS:** el residente lee los de su domicilio y la gestión del fraccionamiento lee los suyos. Solo escribe el servidor.
- **Un solo intento abierto por cuota:** si el residente vuelve a pedir el enlace con las mismas cuotas, se reutiliza la sesión abierta si no ha vencido. Se lee con `sessions.retrieve`; no se vuelve a crear con la misma llave. Si las cuotas son otras, se rechaza con "Ya hay un pago en proceso para alguna de estas cuotas".

### 4.4 Webhook y registro automático
- **Ruta pública** `POST /api/stripe/webhook`:
  - verifica la firma con `STRIPE_WEBHOOK_SECRET` sobre el cuerpo crudo;
  - si la firma no es válida, responde 400;
  - siempre responde 200 rápido a los eventos procesados o ignorados.
- **Eventos:**
  - `checkout.session.completed` con `payment_status = 'paid'`, de una cuenta conectada que corresponda a la del fraccionamiento del intento: registra el pago.
  - `checkout.session.expired`: el intento pasa a `expirado`.
  - `account.updated`: actualiza `cobros_habilitados`.
- **Registro (idempotente y transaccional):**
  - Todo el registro de un intento corre en una sola función SQL (RPC `security definer`), todo o nada: pagos, cuotas pagadas, recibos y estado del intento. Cada pago guarda `pago_en_linea_id`, así un reintento reconoce sus propios pagos y no los confunde con pagos por otro medio.
  - Cada pago se registra con el importe congelado del intento, que es lo que se cobró, aunque el recargo de la cuota haya cambiado mientras tanto.
  - El recálculo de permisos y la sincronización se disparan después, sin bloquear la respuesta al webhook.
  - Se toma el intento con un bloqueo de fila. Si ya está `pagado`, no se hace nada.
  - Por cada cuota se usa una versión de servidor de la lógica actual de `registrarPagoCuota`, extraída a una función común que acepta un cliente service-role:
    - método de pago "Tarjeta (en línea)", un registro nuevo en `metodos_pago`;
    - `fecha_pago` = hoy en America/Mexico_City;
    - `user_id` = el residente que generó el intento;
    - mismo recibo, mismo movimiento (por trigger), cuota marcada como pagada y permisos recalculados una vez al final.
  - El recibo guarda además `stripe: { payment_intent }` para conciliar.
  - **Comisión en los movimientos:** cuando la comisión la absorbe el fraccionamiento, se registra un **egreso** "Comisión de pago en línea" por la comisión estimada del intento, en la misma transacción. El concepto de egreso se crea si no existe. Así los movimientos cuadran con el depósito de Stripe. El recibo del residente no cambia: muestra lo que pagó. Cuando la paga el residente, no hay egreso, porque el fraccionamiento recibe la cuota completa.
  - Se eligió el egreso y no un descuento en el recibo porque el recibo es del residente y él pagó la cuota completa; un descuento ahí lo confundiría y descuadraría el ingreso. Fue decisión mía, entre las dos opciones que dio el usuario.
- **Cuota pagada por otro medio, cancelada o domicilio eliminado mientras tanto:** no se registra un segundo pago. El intento queda en `revisar`, con un detalle de qué cuotas ya estaban pagadas. El administrador ve un aviso para devolver esa parte desde Stripe.

### 4.5 App móvil
- **Entrada:** en "Inicio", junto al adeudo, el botón **"Pagar en línea"**. Solo aparece si el fraccionamiento acepta pagos en línea y hay cuotas pendientes; esto lo indica `estado_app_domicilio` o una ruta `GET …/pagos/opciones` → `{ disponible, comision_a_cargo, tarifa }`.
- **Pantalla "Pagar en línea":**
  - lista de cuotas pendientes y vencidas con casillas, todas marcadas por omisión;
  - importe, comisión si aplica y total;
  - botón **"Pagar $X"**: crea la sesión y abre la URL con `expo-web-browser`;
  - botón secundario **"Copiar enlace"**, con `expo-clipboard`, ya instalado.
- **Al volver** (deep link o cierre del navegador): la app recarga el estado. Si el pago ya entró, muestra "Pago registrado" y las cuotas pagadas con su recibo. Si todavía no, muestra "Estamos confirmando tu pago" y vuelve a consultar unas veces.

### 4.6 Web
- **Pagos y recibos:** el método aparece como "Tarjeta (en línea)".
- **Avisos al administrador:** los pagos en estado `revisar` se muestran como avisos en el dashboard o en la lista de pagos.

## 5. Decisiones mías (corregibles)
- La sesión vence en 30 minutos y se pagan de 1 a 24 cuotas por sesión.
- Por omisión, la comisión la paga el fraccionamiento.
- La tarifa de Stripe es un ajuste editable: 3.6 % + $3 + IVA.
- Las páginas `/pago/exito` y `/pago/cancelado` son simples y públicas.
- Una cuota pagada dos veces queda en `revisar` y no se devuelve automáticamente.

## 6. Pruebas
- **Vitest:**
  - el cálculo del cobro: redondeo y los dos tipos de comisión;
  - la ruta de sesión: pertenencia, cuotas ajenas, pagadas o canceladas, sin cuenta conectada e intento abierto;
  - el webhook: firma inválida, evento duplicado (idempotencia), `paid` y `expired`, cuenta que no coincide, cuota ya pagada → `revisar`, y `account.updated`;
  - la función común de registro.
- **Jest:** la pantalla de pago (selección, total con comisión, abrir y copiar enlace) y la confirmación al volver.
- **Prueba manual en modo test de Stripe:** con una cuenta conectada de prueba, la tarjeta `4242 4242 4242 4242` y la Stripe CLI reenviando el webhook a local.
