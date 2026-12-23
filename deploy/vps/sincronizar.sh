#!/usr/bin/env bash
# Lo llama el crontab de la VPS (reemplaza al cron de Vercel). Lee CRON_SECRET y DOMINIO_ADMIN de deploy/vps/.env.
set -euo pipefail
cd "$(dirname "$0")"
CRON_SECRET=$(grep '^CRON_SECRET=' .env | cut -d= -f2-)
DOMINIO_ADMIN=$(grep '^DOMINIO_ADMIN=' .env | cut -d= -f2-)
curl -fsS --max-time 320 -X POST -H "Authorization: Bearer ${CRON_SECRET}" \
  "https://${DOMINIO_ADMIN}/api/sincronizacion/procesar"
echo
