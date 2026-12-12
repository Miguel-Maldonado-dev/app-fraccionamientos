# Despliegue de preproducción (Vercel + Supabase)

Proyecto de Supabase de preproducción: `rtjbvosrkakllzsaarqt` (`https://rtjbvosrkakllzsaarqt.supabase.co`).

## 1. Base de datos
```bash
supabase link --project-ref rtjbvosrkakllzsaarqt   # pide la contraseña de la base
supabase db push                                   # aplica todas las migraciones de supabase/migrations
```
- Nunca uses `db reset` contra un proyecto remoto.
- `pg_cron` debe estar habilitado. Las migraciones crean las tareas programadas (vencimiento de cuotas y recálculos).
- El super admin inicial se crea aparte. No viene en las migraciones.

## 2. Supabase: autenticación
En *Authentication → URL Configuration*:
- **Site URL:** la URL de Vercel de preproducción, por ejemplo `https://weadmi-preprod.vercel.app`.
- **Redirect URLs:** la misma URL con `/**`.

## 3. Vercel: proyecto web (raíz del repositorio)
- Framework: Next.js. Rama de preproducción: `develop`.
- `vercel.json` define el cron que procesa la cola de sincronización una vez al día a las 06:15 UTC (00:15 en Chihuahua, 15 min después de `procesar-reglas-cobro`; límite del plan Hobby) (`/api/sincronizacion/procesar`). Vercel manda `Authorization: Bearer $CRON_SECRET` automáticamente.
  - En el plan **Hobby**, Vercel solo permite crons una vez al día. Para cada 5 minutos se necesita **Pro**. En Hobby, cambia `schedule` a `"0 12 * * *"` o usa un cron externo que llame a la ruta con el encabezado.
- Tiempos máximos: la sincronización hasta 300 s y el webhook de Stripe 60 s (se declaran con `maxDuration` en cada ruta).

### Variables de entorno (entorno Preview / Production del proyecto de preproducción)

| Variable | Valor | Pública |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://rtjbvosrkakllzsaarqt.supabase.co` | Sí |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | *Project Settings → API Keys → publishable* | Sí |
| `SUPABASE_SERVICE_ROLE_KEY` | *API Keys → secret / service_role* | **No** |
| `ACCESS_CORE_API_URL` | `https://accesscore.cloud/api/v1` | No |
| `ACCESS_CORE_API_KEY` | llave de la instalación de **prueba** | **No** |
| `ACCESS_CORE_API_KEY_APERTURAS` | opcional | **No** |
| `CRON_SECRET` | cadena aleatoria; genérala con `openssl rand -hex 32` | **No** |
| `PUBLIC_SITE_URL` | la URL de Vercel de preproducción | No |
| `STRIPE_SECRET_KEY` | `sk_test_…` | **No** |
| `STRIPE_WEBHOOK_SECRET` | `whsec_…` del webhook de preproducción (ver §4) | **No** |
| `STRIPE_CONNECT_CLIENT_ID` | `ca_…` del OAuth de Connect (modo de prueba) | **No** |
| `STRIPE_OAUTH_STATE_SECRET` | cadena aleatoria; `openssl rand -hex 32` | **No** |
| `APP_WEB_ORIGIN` | origen de la PWA de preproducción (ver §5), sin `/` final | No |

Las que no son públicas nunca llevan el prefijo `NEXT_PUBLIC_`.

## 4. Stripe (modo de prueba)
En *Developers → Webhooks → Add endpoint*:
- **URL:** `<PUBLIC_SITE_URL>/api/stripe/webhook`.
- **Events on Connected accounts:** `checkout.session.completed`, `checkout.session.expired`, `account.updated` y `account.application.deauthorized`.
- Copia el **Signing secret** a `STRIPE_WEBHOOK_SECRET` y vuelve a desplegar.

Para vincular cuentas existentes por OAuth: en *Connect → Settings → OAuth* activa OAuth, copia el Client ID a `STRIPE_CONNECT_CLIENT_ID` y registra como redirect URI `<PUBLIC_SITE_URL>/api/stripe/oauth/callback` (y la de local y producción si aplica).

## 5. PWA de residentes (segundo proyecto de Vercel, opcional)
- **Root Directory:** `mobile`.
- **Build Command:** `npx expo export -p web`.
- **Output Directory:** `dist`.
- **Variable:** `EXPO_PUBLIC_API_URL` = la URL de la web de preproducción.
- Respaldo de rutas a `index.html`; ver `docs/integraciones/pwa-residentes-publicacion.md`.
- Pon su origen en `APP_WEB_ORIGIN` de la web.

## 6. Verificación
1. Entrar como super admin y crear un fraccionamiento de prueba.
2. Vincular la instalación de access-core de prueba y revisar que la cola sincronice. El cron también la procesa.
3. Si se usa Stripe: conectar la cuenta de prueba y hacer un pago con `4242 4242 4242 4242` o con la tarjeta mexicana `4000 0048 4000 0008`.
