#!/usr/bin/env bash
# Instala Supabase autoalojado en la VPS con los ajustes de WEADMI. Correr una sola vez, como el usuario weadmi.
# Uso: deploy/vps/supabase/instalar.sh api.tudominio.com admin.tudominio.com app.tudominio.com
set -euo pipefail
API="${1:?Falta el dominio de la API (api.tudominio.com)}"
ADMIN="${2:?Falta el dominio de la administración}"
PWA="${3:?Falta el dominio de la PWA}"
AQUI="$(cd "$(dirname "$0")" && pwd)"
DESTINO="$HOME/supabase"

docker network inspect weadmi >/dev/null 2>&1 || docker network create weadmi

# 1. Proyecto oficial: el script de Supabase clona docker/ de la última versión estable y genera secretos y llaves.
cd "$HOME"
curl -fsSL https://raw.githubusercontent.com/supabase/supabase/master/docker/setup.sh -o /tmp/supabase-setup.sh
sh /tmp/supabase-setup.sh -y --skip-deps --project-dir supabase
cd "$DESTINO"

# 2. Ajustes de WEADMI
cp "$AQUI/docker-compose.weadmi.yml" .
poner() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
poner COMPOSE_FILE docker-compose.yml:docker-compose.weadmi.yml
poner SUPABASE_PUBLIC_URL "https://$API"
poner API_EXTERNAL_URL "https://$API/auth/v1"
poner SITE_URL "https://$ADMIN"
poner ADDITIONAL_REDIRECT_URLS "https://$ADMIN/**,https://$PWA/**"
# Los usuarios los crea la administración (auth.admin.createUser): nadie se registra solo.
poner DISABLE_SIGNUP true
poner DASHBOARD_USERNAME weadmi
poner DASHBOARD_PASSWORD "$(openssl rand -hex 24)"
chmod 600 .env

# 3. Arranque
docker compose pull
docker compose up -d
docker compose ps

echo
echo "Listo. Valores para deploy/vps/.env del front (no los pegues en chats ni en el repositorio):"
echo "  NEXT_PUBLIC_SUPABASE_URL=https://$API"
echo "  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / SUPABASE_SERVICE_ROLE_KEY: SUPABASE_PUBLISHABLE_KEY y SUPABASE_SECRET_KEY de $DESTINO/.env"
echo "  Contraseña de Postgres (para las migraciones): POSTGRES_PASSWORD de $DESTINO/.env"
echo "  Studio: https://supabase.<dominio> cuando el front esté arriba (usuario y hash de Caddy en deploy/vps/.env)"
