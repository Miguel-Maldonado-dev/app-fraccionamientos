#!/usr/bin/env bash
# Actualiza el front en la VPS: descarga las imágenes que compiló GitHub Actions y reinicia.
# No compila aquí, para no quitarle CPU a Supabase. Versión fija: IMAGEN_VERSION=<sha> ./desplegar.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
# compose.yml y Caddyfile: con un clon de git se actualizan aquí; sin él, se copian con rsync desde el repo.
if [ -d .git ]; then git pull --ff-only origin main; fi
c="docker compose -f deploy/vps/compose.yml --env-file deploy/vps/.env"
$c pull admin web
$c up -d --no-build
docker image prune -f >/dev/null
$c ps
