-- Paginación de sincronización y vigilancia (spec 2026-12-01 §4.2, §4.4, §4.5).
-- 1. sincronizaciones_abiertas: tareas no `ok` con la dirección del domicilio (JOIN en lugar del
--    `.in('id', ids)` del cliente). security_invoker: respeta la RLS de ambas tablas.
-- 2. sincronizaciones_ultimas: la última tarea por entidad (distinct on), para estadoDeEntidades.
-- 3. domicilios_vigilancia: búsqueda sin acentos, orden natural y página (p_desde, p_limite) con total.

-- La collation la crea también 20261207090300; aquí se asegura para no depender del orden.
create collation if not exists public.natural_es (provider = icu, locale = 'es-u-kn-true');

-- 1. Tareas abiertas ----------------------------------------------------------------------
create view public.sincronizaciones_abiertas
with (security_invoker = on)
as
select s.*, d.direccion
from public.sincronizaciones_acceso s
left join public.domicilios d on d.id = s.domicilio_id
where s.estado <> 'ok';

comment on view public.sincronizaciones_abiertas is
  'Tareas de sincronización no ok con la dirección del domicilio (null si se borró o no es visible).';

revoke all on public.sincronizaciones_abiertas from public, anon, authenticated;
grant select on public.sincronizaciones_abiertas to authenticated, service_role;

-- 2. Última tarea por entidad -------------------------------------------------------------
create view public.sincronizaciones_ultimas
with (security_invoker = on)
as
select distinct on (s.fraccionamiento_id, s.entidad, s.entidad_id)
       s.id, s.fraccionamiento_id, s.entidad, s.entidad_id, s.estado, s.ultimo_error, s.created_at
from public.sincronizaciones_acceso s
where s.entidad_id is not null
order by s.fraccionamiento_id, s.entidad, s.entidad_id, s.created_at desc, s.id desc;

comment on view public.sincronizaciones_ultimas is
  'Última tarea (por created_at) de cada entidad sincronizada. Filtrar por entidad y entidad_id.';

revoke all on public.sincronizaciones_ultimas from public, anon, authenticated;
grant select on public.sincronizaciones_ultimas to authenticated, service_role;

create index if not exists sincronizaciones_acceso_entidad_idx
  on public.sincronizaciones_acceso (fraccionamiento_id, entidad, entidad_id, created_at desc);
create index if not exists sincronizaciones_acceso_abiertas_idx
  on public.sincronizaciones_acceso (fraccionamiento_id, created_at) where estado <> 'ok';

-- 3. Domicilios de vigilancia paginados -------------------------------------------------------
drop function public.domicilios_vigilancia(text);

create function public.domicilios_vigilancia(
  p_busqueda text default null,
  p_desde integer default 0,
  p_limite integer default 50
)
returns table (
  domicilio_id bigint,
  direccion text,
  residente_principal text,
  telefono_mascara text,
  tiene_telefono boolean,
  acceso_activo boolean,
  total bigint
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
    select public.texto_busqueda(p_busqueda) as texto
  ),
  filtrados as (
    select d.id, d.direccion, r.nombre, r.telefono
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
    where q.texto = ''
       or strpos(public.texto_busqueda(d.direccion), q.texto) > 0
       or strpos(public.texto_busqueda(r.nombre), q.texto) > 0
  ),
  pagina as (
    select f.*, count(*) over () as total
    from filtrados f
    order by f.direccion collate public.natural_es, f.id
    offset greatest(coalesce(p_desde, 0), 0)
    limit least(greatest(coalesce(p_limite, 50), 1), 100)
  )
  -- Morosidad y máscara solo para las filas de la página.
  select p.id,
         p.direccion,
         p.nombre,
         private.mascara_telefono(p.telefono),
         nullif(btrim(p.telefono), '') is not null,
         not coalesce(private.moroso_efectivo(p.id), false),
         p.total
  from pagina p
  order by p.direccion collate public.natural_es, p.id;
$$;

comment on function public.domicilios_vigilancia(text, integer, integer) is
  'Vista restringida de domicilios para vigilancia del fraccionamiento actual, paginada (máx. 100) con '
  'total; vacía para otros roles.';

revoke execute on function public.domicilios_vigilancia(text, integer, integer) from public, anon;
grant execute on function public.domicilios_vigilancia(text, integer, integer) to authenticated, service_role;
