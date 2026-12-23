#!/usr/bin/env bash
# Respaldo diario de Postgres fuera de la VPS: pg_dump comprimido, cifrado con age y subido a Backblaze B2 con rclone.
# Requisitos (una vez): apt install age rclone; `rclone config` con un remoto "b2" (llave de B2 solo de escritura);
# la llave PÚBLICA de age en ~/.respaldo-age.pub (la privada se guarda fuera de la VPS).
# La retención la hace B2 con una regla de ciclo de vida del bucket (p. ej. borrar a los 90 días),
# así la llave de esta VPS no necesita permiso para borrar.
# crontab: 30 7 * * * /home/weadmi/weadmi/deploy/vps/supabase/respaldar.sh >> /home/weadmi/respaldos.log 2>&1
set -euo pipefail
BUCKET="${RESPALDO_BUCKET:-b2:weadmi-respaldos}"
LLAVE="${RESPALDO_LLAVE:-$HOME/.respaldo-age.pub}"
FECHA="$(date -u +%Y-%m-%dT%H%MZ)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT

# Base completa (esquemas de Supabase incluidos: auth, cron, etc.) y roles.
docker exec supabase-db pg_dump -U postgres -d postgres -Fc --no-owner > "$TMP/postgres.dump"
docker exec supabase-db pg_dumpall -U postgres --roles-only > "$TMP/roles.sql"
cp "$HOME/supabase/.env" "$TMP/supabase.env"
cp "$(dirname "$0")/../.env" "$TMP/front.env"

tar -C "$TMP" -czf - postgres.dump roles.sql supabase.env front.env \
  | age -R "$LLAVE" > "$TMP/weadmi-$FECHA.tar.gz.age"
rclone copy "$TMP/weadmi-$FECHA.tar.gz.age" "$BUCKET/diario/"
echo "$(date -u +%FT%TZ) respaldo subido: weadmi-$FECHA.tar.gz.age ($(du -h "$TMP/weadmi-$FECHA.tar.gz.age" | cut -f1))"
