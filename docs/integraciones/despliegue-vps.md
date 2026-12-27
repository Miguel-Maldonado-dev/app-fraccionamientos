# Despliegue de producción en VPS

Toda la producción corre en una sola VPS con Docker: la plataforma de administración (Next.js), la PWA de residentes y Supabase autoalojado. Las imágenes del front se compilan en GitHub Actions; la VPS solo las descarga.

```
Internet ──443──▶ Caddy (contenedor "web", HTTPS automático)
                   ├─ weadmi.com (+www) ──▶ sitio web de ventas (Astro estático, sitio/)
                   ├─ admin.weadmi.com ──▶ Next.js ("admin", 1 GB / 1 vCPU máx.)
                   ├─ app.weadmi.com   ──▶ PWA estática (dentro de Caddy)
                   ├─ api.weadmi.com       ──▶ gateway de Supabase (solo /auth/v1 y /rest/v1)
                   ├─ supabase.weadmi.com    ──▶ Supabase Studio (contraseña de Caddy + IPs opcionales)
                   └─ portainer.weadmi.com ──▶ Portainer (su propio login + IPs opcionales)
Supabase (~/supabase): Postgres 17 + pg_cron, Auth, PostgREST, Studio, meta, gateway  (~650 MB)
Solo en 127.0.0.1 de la VPS (túnel SSH): Postgres :5433
crontab: sincronización diaria (06:15 UTC) y respaldo diario a Backblaze B2 (07:30 UTC)
```

**Capacidad:** se arranca con un Hostinger KVM 2 (2 vCPU, 8 GB, 100 GB NVMe). Con más carga se sube a KVM 4 y luego a KVM 8 desde el panel de Hostinger, sin migrar; los contenedores arrancan solos después del reinicio.

**Archivos:**
- `Dockerfile`: la administración.
- `.github/workflows/imagenes-vps.yml`: compila y publica las imágenes.
- `deploy/vps/`: `compose.yml`, `Caddyfile`, `Dockerfile.web`, `.env.example`, `desplegar.sh` y `sincronizar.sh`.
- `deploy/vps/supabase/`: `instalar.sh`, `docker-compose.weadmi.yml` y `respaldar.sh`.

**Qué se probó:** Supabase reducido levantado con el compose oficial más el override de WEADMI; las 71 migraciones aplicadas; `pg_cron` con su tarea; alta de usuario con `sb_secret` e inicio de sesión con `sb_publishable` a través del gateway. Las imágenes del front se compilaron y arrancaron localmente.

## 1. Antes de empezar
- **VPS:** Hostinger KVM 2 con la plantilla "Ubuntu 24.04 con Docker".
- **DNS:** siete registros **A** hacia la IP de la VPS: `@`, `www`, `admin`, `app`, `api`, `supabase` y `portainer` de `weadmi.com`. Caddy no puede emitir certificados hasta que resuelvan.
- **Backblaze B2:** una cuenta, para los respaldos (paso 7).

## 2. Preparar la VPS (una sola vez, como root)
```bash
adduser weadmi && usermod -aG sudo,docker weadmi
rsync --archive --chown=weadmi:weadmi ~/.ssh /home/weadmi
apt update && apt -y upgrade && apt -y install ufw fail2ban unattended-upgrades git age rclone

# Firewall: solo SSH y web (Postgres no se abre)
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw enable

# Después de comprobar que entras como weadmi con tu llave:
sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/; s/^#\?PermitRootLogin .*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh

# Swap de 2 GB: margen para picos de memoria
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```
Docker publica sus puertos por fuera de `ufw`. Por eso los de Supabase solo escuchan en `127.0.0.1`, y Caddy es lo único que se expone.

## 3. Supabase
Como `weadmi`:
```bash
git clone <url-del-repo> ~/weadmi     # repo privado: usa una deploy key de solo lectura
~/weadmi/deploy/vps/supabase/instalar.sh api.weadmi.com admin.weadmi.com app.weadmi.com
```
El script hace lo siguiente:
- usa el instalador oficial de Supabase, que genera contraseñas y llaves;
- apaga lo que WEADMI no usa (Realtime, Storage, imgproxy, Edge Functions y Supavisor);
- desactiva el registro libre de usuarios;
- conecta Studio a la red de Caddy y deja Postgres solo en `127.0.0.1`;
- imprime de dónde sacar los valores para el front.

**Guarda `~/supabase/.env` en tu gestor de contraseñas.** Si pierdes ese archivo, no puedes descifrar las sesiones ni entrar a la base.

### Migraciones (desde tu computadora)
```bash
ssh -N -L 5433:127.0.0.1:5433 weadmi@<ip-vps> &      # túnel a Postgres
supabase db push --db-url "postgresql://postgres:<POSTGRES_PASSWORD>@127.0.0.1:5433/postgres?sslmode=disable" --include-all
```
- `sslmode=disable` es seguro aquí porque el tráfico va cifrado por el túnel SSH.
- Repite este paso en cada despliegue que traiga migraciones nuevas, **antes** de `desplegar.sh`.

### Studio y super admin inicial
- Abre `https://supabase.weadmi.com` con `STUDIO_USUARIO` y la contraseña cuyo hash pusiste en `deploy/vps/.env` (paso 5). Studio queda disponible cuando el front ya está arriba.
- En *Authentication → Users → Add user*, crea tu usuario con *Auto confirm*.
- En el *SQL Editor*:
  ```sql
  insert into public.perfiles (id, rol, nombre, email)
  select id, 'super_admin', 'Tu nombre', email from auth.users where email = 'tu-correo@dominio';
  ```

## 4. Imágenes en GitHub (una sola vez)
1. En *Settings → Secrets and variables → Actions → Variables* crea:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://api.weadmi.com`;
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = el `SUPABASE_PUBLISHABLE_KEY` de `~/supabase/.env`;
   - `DOMINIO_ADMIN` = `admin.weadmi.com`, sin `https://`.

   Son valores públicos porque terminan en el JavaScript. Los secretos nunca van aquí.
2. Corre el workflow **Imágenes VPS** desde la pestaña Actions, o haz push a `main`.
3. En GitHub crea un *personal access token (classic)* con solo `read:packages`. En la VPS:
   `echo <token> | docker login ghcr.io -u <usuario-github> --password-stdin`

## 5. Front
```bash
cd ~/weadmi
cp deploy/vps/.env.example deploy/vps/.env && chmod 600 deploy/vps/.env && nano deploy/vps/.env
deploy/vps/desplegar.sh
docker compose -f deploy/vps/compose.yml --env-file deploy/vps/.env logs -f web   # ver la emisión de certificados
```
- `SUPABASE_SERVICE_ROLE_KEY` es el `SUPABASE_SECRET_KEY` de `~/supabase/.env`.
- Genera `CRON_SECRET` y `STRIPE_OAUTH_STATE_SECRET` con `openssl rand -hex 32`.
- **Studio:** elige una contraseña larga (20 caracteres o más) y genera su hash con `docker run --rm caddy:2 caddy hash-password --plaintext '<contraseña>'`. Ponlo en `STUDIO_HASH` **entre comillas simples**: lleva signos `$` que Docker Compose interpretaría.
- **`IPS_PANELES`:** si tienes IP fija (oficina o casa), ponla, por ejemplo `201.0.0.10/32`. Así Studio y Portainer solo abren desde ahí y cualquier otra IP recibe 403. Vacío permite cualquier IP.

### Portainer: primer acceso
Abre `https://portainer.weadmi.com` **en los primeros 5 minutos** después del primer arranque y crea el usuario administrador, con una contraseña larga y distinta a la de Studio. Si pasan los 5 minutos, Portainer se bloquea por seguridad; reinícialo con `docker compose -f deploy/vps/compose.yml --env-file deploy/vps/.env restart portainer` y vuelve a intentar.
- Portainer controla Docker, así que **equivale a ser root en la VPS**. Úsalo para ver logs, estado y reinicios.
- **No actualices ni recrees contenedores desde Portainer:** el front se actualiza con `desplegar.sh` y Supabase con su guía (paso 9). Si los cambias desde ahí, los `.env` y los overrides pueden quedar desalineados.

Comprueba que abran `https://admin.weadmi.com` y `https://app.weadmi.com`, y que `https://api.weadmi.com/auth/v1/health` responda.

## 6. Crons
```bash
crontab -e
15 6 * * * /home/weadmi/weadmi/deploy/vps/sincronizar.sh >> /home/weadmi/sincronizacion.log 2>&1
30 7 * * * /home/weadmi/weadmi/deploy/vps/supabase/respaldar.sh >> /home/weadmi/respaldos.log 2>&1
```
Las tareas internas de cobro (`procesar-reglas-cobro`) las corre `pg_cron` dentro de Postgres; no necesitan crontab.

## 7. Respaldos externos (obligatorio antes de cargar datos reales)
1. **Backblaze B2:**
   - crea un bucket privado `weadmi-respaldos` con *Object Lock* y una regla de ciclo de vida que borre a los 90 días;
   - crea una *application key* limitada a ese bucket con solo `writeFiles` y `listFiles`, sin `deleteFiles`.
2. **En la VPS:** `rclone config`, con un remoto llamado `b2` y esa llave.
3. **En tu computadora (nunca en la VPS):**
   - `age-keygen -o weadmi-respaldo.key`;
   - guarda ese archivo en tu gestor de contraseñas;
   - copia la línea `public key: age1…` a `~/.respaldo-age.pub` en la VPS.
4. **Prueba:** corre `deploy/vps/supabase/respaldar.sh` a mano y verifica que el archivo aparezca en B2.
5. **Restaurar una vez al mes,** en otra máquina:
   ```bash
   age -d -i weadmi-respaldo.key weadmi-<fecha>.tar.gz.age | tar xz
   pg_restore -d "<url-de-una-base-de-prueba>" --no-owner --clean --if-exists postgres.dump
   ```
El respaldo incluye la base, los roles y los dos `.env`. Es diario, así que se puede perder hasta un día de datos. Cuando haya más operación, conviene pasar a WAL-G, que permite restaurar a cualquier minuto.

## 8. Servicios externos
- **Stripe (modo live para producción):**
  - webhook `https://admin.weadmi.com/api/stripe/webhook` con los 4 eventos y el *payload* "Resumen";
  - redirect URI de OAuth `https://admin.weadmi.com/api/stripe/oauth/callback`;
  - llaves `sk_live_`, `ca_` y `whsec_` en `deploy/vps/.env`.
- **Access Core:** no cambia nada.
- **Vercel:** el proyecto de preproducción sigue igual, con su propio Supabase en la nube.

## 9. Actualizar
1. Haz push a `main` y espera a que termine **Imágenes VPS**.
2. Si hay migraciones nuevas, aplícalas (paso 3).
3. En la VPS: `~/weadmi/deploy/vps/desplegar.sh`

Para regresar a una versión anterior: `IMAGEN_VERSION=<sha del commit> ~/weadmi/deploy/vps/desplegar.sh`.

**Actualizar Supabase:** primero corre `respaldar.sh` y después, en `~/supabase`, sigue la guía oficial (`sh update.sh`, luego `sh run.sh pull && sh run.sh recreate`). Vuelve a comprobar que `docker-compose.weadmi.yml` siga en `COMPOSE_FILE`.

## 10. Operación
- **Front:** `docker compose -f deploy/vps/compose.yml --env-file deploy/vps/.env logs -f admin`
- **Supabase:** `cd ~/supabase && docker compose ps` y `docker compose logs -f auth`
- **Memoria:** `docker stats --no-stream`. Si Postgres y el front ya se acercan al total, es momento de pasar a KVM 4 y subir los topes de `compose.yml`.

## Notas
- El sitio web (`sitio/`) se compila en la misma imagen que la PWA. Para cambiar textos, edita `sitio/src/components/`, haz push a `main` y corre `desplegar.sh`. El número de WhatsApp está en `sitio/src/lib/whatsapp.ts`.
- Las variables `NEXT_PUBLIC_*` y `EXPO_PUBLIC_*` se incrustan al compilar. Si cambias alguna, vuelve a correr el workflow; reiniciar no basta.
- `APP_WEB_ORIGIN` debe ser exactamente `https://app.weadmi.com` para que la PWA pase CORS.
- `APP_CUENTAS_SIN_LIGADO` (opcional) lista los `user_id` de las cuentas de prueba que entran desde cualquier dispositivo, para la revisión de las tiendas. Se cambia en `~/weadmi/deploy/vps/.env` y se aplica con `desplegar.sh`; vacía, nadie queda exento.
- `next.config.ts` usa `output: "standalone"`. Vercel lo ignora.
- La app móvil de las tiendas apuntará a `https://admin.weadmi.com` (API) y a `https://api.weadmi.com` (Supabase).
