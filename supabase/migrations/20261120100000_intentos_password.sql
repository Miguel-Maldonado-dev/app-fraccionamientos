-- Carga masiva (Task 3): intentos fallidos de `POST /api/app/password` (contraseña actual incorrecta).
-- El endpoint permite máximo 5 fallos por usuario en 15 minutos. Solo service-role lee y escribe.

create table public.intentos_password (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  creado_en timestamptz not null default now()
);

create index intentos_password_user_creado_idx on public.intentos_password (user_id, creado_en);

alter table public.intentos_password enable row level security;
revoke all on table public.intentos_password from anon, authenticated;
