-- Rol vigilancia (spec 2026-11-30 §4.1–4.2): vista restringida de domicilios y bitácora
-- de "Ver teléfono". Vigilancia no lee `residentes` (20261206090000); esta RPC le
-- devuelve solo dirección, residente principal, teléfono enmascarado y estado de acceso.

-- Bitácora de consultas de teléfono --------------------------------------------------
create table public.consultas_telefono_vigilancia (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  fraccionamiento_id bigint not null references public.fraccionamientos (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  domicilio_id bigint not null references public.domicilios (id) on delete cascade,
  residente_id bigint references public.residentes (id) on delete set null
);

comment on table public.consultas_telefono_vigilancia is
  'Bitácora de "Ver teléfono" de vigilancia. Escritura solo con service-role.';

-- Límite por hora por usuario y lectura del administrador por fraccionamiento.
create index consultas_telefono_vigilancia_user_created_idx
  on public.consultas_telefono_vigilancia (user_id, created_at desc);
create index consultas_telefono_vigilancia_fracc_created_idx
  on public.consultas_telefono_vigilancia (fraccionamiento_id, created_at desc);
create index consultas_telefono_vigilancia_domicilio_idx
  on public.consultas_telefono_vigilancia (domicilio_id);
create index consultas_telefono_vigilancia_residente_idx
  on public.consultas_telefono_vigilancia (residente_id);

alter table public.consultas_telefono_vigilancia enable row level security;

revoke all on public.consultas_telefono_vigilancia from anon, authenticated;
grant select on public.consultas_telefono_vigilancia to authenticated;
grant all on public.consultas_telefono_vigilancia to service_role;

create policy consultas_telefono_vigilancia_select
  on public.consultas_telefono_vigilancia
  for select to authenticated
  using (
    (select private.tiene_rol(array['administrador']::public.rol_usuario[]))
    and fraccionamiento_id = (select private.fraccionamiento_actual())
  );

-- Máscara: primeros 3 dígitos y últimos 2 ("614 *** **67") ----------------------------
create function private.mascara_telefono(p_telefono text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when d is null or length(d) = 0 then null
           when length(d) < 6 then '***'
           else left(d, 3) || ' *** **' || right(d, 2)
         end
  from (select regexp_replace(coalesce(p_telefono, ''), '\D', '', 'g') as d) s;
$$;

revoke execute on function private.mascara_telefono(text) from public, anon;
grant execute on function private.mascara_telefono(text) to authenticated, service_role;

-- RPC de la vista de vigilancia --------------------------------------------------------
create function public.domicilios_vigilancia(p_busqueda text default null)
returns table (
  domicilio_id bigint,
  direccion text,
  residente_principal text,
  telefono_mascara text,
  tiene_telefono boolean,
  acceso_activo boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with ctx as (
    select private.fraccionamiento_actual() as fid
    where private.tiene_rol(array['vigilancia']::public.rol_usuario[])
  ),
  q as (
    select nullif(lower(btrim(coalesce(p_busqueda, ''))), '') as texto
  )
  select d.id,
         d.direccion,
         r.nombre,
         private.mascara_telefono(r.telefono),
         nullif(btrim(r.telefono), '') is not null,
         not coalesce(private.moroso_efectivo(d.id), false)
  from ctx
  join public.domicilios d on d.fraccionamiento_id = ctx.fid
  left join lateral (
    select re.nombre, re.telefono
    from public.residentes re
    where re.domicilio_id = d.id and re.es_principal is true
    order by re.id
    limit 1
  ) r on true
  cross join q
  where q.texto is null
     or strpos(lower(d.direccion), q.texto) > 0
     or strpos(lower(coalesce(r.nombre, '')), q.texto) > 0
  order by d.direccion, d.id;
$$;

comment on function public.domicilios_vigilancia(text) is
  'Vista restringida de domicilios para vigilancia del fraccionamiento actual; vacía para otros roles.';

revoke execute on function public.domicilios_vigilancia(text) from public, anon;
grant execute on function public.domicilios_vigilancia(text) to authenticated, service_role;
