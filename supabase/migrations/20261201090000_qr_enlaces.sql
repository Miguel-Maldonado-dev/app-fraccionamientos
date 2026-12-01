-- Enlace público corto de un pase QR (spec 2026-11-27-qr-enlace-publico, §1).
-- Solo guarda el token; los datos del pase siempre se consultan en access-core.
-- RLS activado sin políticas: solo la usa el servidor con service-role.
create table public.qr_enlaces (
  token text primary key check (token ~ '^[A-Za-z0-9]{16}$'),
  qr_id uuid not null,
  domicilio_id bigint not null,
  fraccionamiento_id bigint not null references public.fraccionamientos (id),
  created_at timestamptz not null default now(),
  constraint qr_enlaces_qr_id_key unique (qr_id),
  constraint qr_enlaces_domicilio_id_fkey foreign key (domicilio_id, fraccionamiento_id)
    references public.domicilios (id, fraccionamiento_id) on update cascade on delete cascade
);
alter table public.qr_enlaces enable row level security;
create index qr_enlaces_domicilio_id_idx on public.qr_enlaces (domicilio_id, fraccionamiento_id);
create index qr_enlaces_fraccionamiento_id_idx on public.qr_enlaces (fraccionamiento_id);
revoke all on table public.qr_enlaces from anon, authenticated;
grant select, insert, delete on public.qr_enlaces to service_role;
