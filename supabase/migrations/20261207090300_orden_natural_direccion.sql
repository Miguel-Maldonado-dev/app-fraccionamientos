-- Orden natural por dirección ("Casa 2" antes que "Casa 10"), como el localeCompare numérico del navegador.
-- Las RPC buscar_* de 20261207090100 devuelven ya ordenadas (desempate por id); el cliente no reordena.

create collation if not exists public.natural_es (provider = icu, locale = 'es-u-kn-true');


-- Cuotas del periodo ---------------------------------------------------------------

create or replace function public.buscar_cuotas_periodo(
  p_anio integer,
  p_mes integer,
  p_estatus text default null,
  p_q text default null
)
returns setof public.cuotas_info
language sql
stable
security invoker
set search_path = ''
as $$
  select c.*
  from public.cuotas_info c
  where c.anio = p_anio
    and c.mes = p_mes
    -- Mismo criterio que estatusVisible(): el calculado ('En gracia') o, si falta, el almacenado.
    and (p_estatus is null or coalesce(c.estatus_calculado, c.estatus) = p_estatus)
    and (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(c.direccion), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(c.residente_principal), public.texto_busqueda(p_q)) > 0)
  order by c.direccion collate public.natural_es, c.id
$$;

create or replace function public.resumen_cuotas_periodo(
  p_anio integer,
  p_mes integer,
  p_estatus text default null,
  p_q text default null
)
returns table (total bigint, importe numeric, pendientes bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*),
    coalesce(sum(c.importe_cuota), 0),
    count(*) filter (where coalesce(c.estatus_calculado, c.estatus) in ('Pendiente', 'En gracia', 'Vencido'))
  from public.buscar_cuotas_periodo(p_anio, p_mes, p_estatus, p_q) c
$$;

-- Domicilios ------------------------------------------------------------------------

-- p_tipo_cuota = '__sin_tipo__': domicilios sin tipo de cuota. p_acceso = 'manual': con ajuste manual.
create or replace function public.buscar_domicilios(
  p_q text default null,
  p_estatus text default null,
  p_tipo_cuota text default null,
  p_acceso text default null
)
returns setof public.domicilios_info
language sql
stable
security invoker
set search_path = ''
as $$
  select d.*
  from public.domicilios_info d
  where (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(d.direccion), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(d.residente_principal), public.texto_busqueda(p_q)) > 0)
    and (p_estatus is null or d.estatus = p_estatus)
    and (p_tipo_cuota is null
         or (p_tipo_cuota = '__sin_tipo__' and d.tipo_cuota is null)
         or d.tipo_cuota = p_tipo_cuota)
    and (p_acceso is null
         or (p_acceso = 'manual' and d.acceso_manual)
         or d.acceso = p_acceso)
  order by d.direccion collate public.natural_es, d.id
$$;

create or replace function public.resumen_domicilios(
  p_q text default null,
  p_estatus text default null,
  p_tipo_cuota text default null,
  p_acceso text default null
)
returns table (total bigint, al_corriente bigint, morosos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where d.estatus = 'Al corriente'),
    count(*) filter (where d.estatus = 'Moroso')
  from public.buscar_domicilios(p_q, p_estatus, p_tipo_cuota, p_acceso) d
$$;

-- Residentes ------------------------------------------------------------------------

create or replace function public.buscar_residentes(
  p_q text default null,
  p_domicilio_id bigint default null
)
returns table (
  id bigint,
  created_at timestamptz,
  domicilio_id bigint,
  es_principal boolean,
  fraccionamiento_id bigint,
  nombre text,
  telefono text,
  user_id uuid,
  direccion text
)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.created_at, r.domicilio_id, r.es_principal, r.fraccionamiento_id, r.nombre, r.telefono,
         r.user_id, d.direccion
  from public.residentes r
  left join public.domicilios d on d.id = r.domicilio_id
  where (p_domicilio_id is null or r.domicilio_id = p_domicilio_id)
    and (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(r.nombre), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(r.telefono), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(d.direccion), public.texto_busqueda(p_q)) > 0)
  order by d.direccion collate public.natural_es, r.id
$$;

