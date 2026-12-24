#!/usr/bin/env bash
# Crea un super admin de WEADMI en el Supabase de la VPS. La contraseña se genera aquí y se guarda en
# ~/credenciales-superadmin.txt (600); nunca se imprime.
# Uso: CORREO=<correo> deploy/vps/supabase/crear-super-admin.sh "Nombre Apellido"
set -euo pipefail
CORREO="${CORREO:?Define CORREO=<correo> antes del comando}"
NOMBRE="${1:?Falta el nombre entre comillas}"
API="https://$(grep '^DOMINIO_API=' "$(dirname "$0")/../.env" | cut -d= -f2-)"
SK=$(grep '^SUPABASE_SECRET_KEY=' ~/supabase/.env | cut -d= -f2-)
PK=$(grep '^SUPABASE_PUBLISHABLE_KEY=' ~/supabase/.env | cut -d= -f2-)
CLAVE=$(openssl rand -base64 30 | tr -d '/+=' | cut -c1-24)

R=$(jq -n --arg e "$CORREO" --arg p "$CLAVE" '{email:$e,password:$p,email_confirm:true}' \
  | curl -s -X POST "$API/auth/v1/admin/users" -H "apikey: $SK" -H 'Content-Type: application/json' -d @-)
ID=$(echo "$R" | jq -r '.id // empty')
[ -n "$ID" ] || { echo "No se pudo crear el usuario: $(echo "$R" | jq -c '{code,msg,error_code}')"; exit 1; }

docker exec -i supabase-db psql -U postgres -v ON_ERROR_STOP=1 -qtA \
  -v id="$ID" -v nombre="$NOMBRE" -v correo="$CORREO" <<'SQL'
insert into public.perfiles (id, rol, nombre, email) values (:'id', 'super_admin', :'nombre', :'correo') returning rol, nombre;
SQL

umask 077
printf 'WEADMI super admin (%s)\ncorreo: %s\ncontraseña: %s\n' "${API/api./admin.}" "$CORREO" "$CLAVE" > ~/credenciales-superadmin.txt
CODIGO=$(jq -n --arg e "$CORREO" --arg p "$CLAVE" '{email:$e,password:$p}' \
  | curl -s -o /dev/null -w '%{http_code}' -X POST "$API/auth/v1/token?grant_type=password" -H "apikey: $PK" -H 'Content-Type: application/json' -d @-)
echo "Inicio de sesión de prueba: $CODIGO (200 = correcto). Contraseña en ~/credenciales-superadmin.txt"
