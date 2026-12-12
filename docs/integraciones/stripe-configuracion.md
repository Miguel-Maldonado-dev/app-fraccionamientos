# Pagos en línea con Stripe: configuración

## Cuenta de plataforma (WEADMI)
1. **Crear la cuenta:** en dashboard.stripe.com, con país México.
2. **Activar Connect:** Connect → Get started → plataforma. Hay que completar el perfil de plataforma (nombre, sitio y logo) y permitir cuentas **Standard**.
3. **Llave secreta:** está en Developers → API keys. Es `sk_test_…` en pruebas y `sk_live_…` en producción.

## Variables de entorno (solo servidor, nunca `NEXT_PUBLIC_`)
```
STRIPE_SECRET_KEY=sk_...
STRIPE_WEBHOOK_SECRET=whsec_...
PUBLIC_SITE_URL=https://weadmi.com
STRIPE_CONNECT_CLIENT_ID=ca_...
STRIPE_OAUTH_STATE_SECRET=<openssl rand -hex 32>
```
`PUBLIC_SITE_URL` es obligatoria en producción. De ella salen las páginas de regreso (`/pago/exito` y `/pago/cancelado`) y los enlaces de alta de las cuentas.

## Webhook
- **Producción:** en Developers → Webhooks, agregar el endpoint `https://weadmi.com/api/stripe/webhook` con **"Events on Connected accounts"** y estos eventos:
  - `checkout.session.completed`
  - `checkout.session.expired`
  - `account.updated`
  - `account.application.deauthorized`

  Su secreto (`whsec_…`) va en `STRIPE_WEBHOOK_SECRET`.
- **Local:**
  ```
  brew install stripe/stripe-cli/stripe
  stripe login
  stripe listen --forward-connect-to localhost:3000/api/stripe/webhook --events checkout.session.completed,checkout.session.expired,account.updated,account.application.deauthorized
  ```
  Usa el `whsec_…` que imprime este comando.

## Vincular cuentas de Stripe existentes (OAuth)
1. En Connect → Settings → **OAuth**, activar OAuth para cuentas Standard y copiar el **Client ID** (`ca_…`) a `STRIPE_CONNECT_CLIENT_ID`.
2. Registrar las URL de regreso (redirect URIs), una por entorno:
   - `http://localhost:3000/api/stripe/oauth/callback`
   - `https://weadmi-dev.vercel.app/api/stripe/oauth/callback`
   - `https://weadmi.com/api/stripe/oauth/callback`
3. Generar `STRIPE_OAUTH_STATE_SECRET` con `openssl rand -hex 32`.
4. Suscribir el webhook de Connect también al evento `account.application.deauthorized`.

## Conectar un fraccionamiento
1. Consola → fraccionamiento → pestaña **Cobro** → **Pagos en línea** → **Conectar Stripe**. Solo lo puede hacer el super admin.
2. El enlace de alta se abre o se copia para el administrador del fraccionamiento. Caduca rápido; si vence, se genera otro con el mismo botón.
3. Cuando el estado pasa a **Activa**, aparece "Pagar en línea" en la app de sus residentes.
4. El administrador del fraccionamiento elige en **Configuración** quién paga la comisión.

## Operación
- **Solo tarjeta.** Stripe deposita al fraccionamiento, y las devoluciones y los contracargos se hacen en su propio panel de Stripe.
- **Pagos "por revisar":** aparecen en Pagos cuando una cuota ya estaba pagada o cancelada al confirmarse el cobro. Hay que devolverlos desde Stripe con la referencia `payment_intent`.
- **Tarifa de Stripe:** el super admin la edita en el Inicio de la consola.

## Prueba local
1. Conectar un fraccionamiento con los datos de prueba que ofrece el alta de Stripe.
2. En la app, abrir "Pagar en línea" y pagar con la tarjeta `4242 4242 4242 4242` (cualquier fecha futura y cualquier CVC).
3. Verificar que la cuota quede pagada, con su recibo y su movimiento. Si la comisión la absorbe el fraccionamiento, también debe aparecer el egreso "Comisión por pago en línea · Pago referencia: …".
