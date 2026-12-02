-- Paginación de Movimientos y Pagos (spec 2026-12-01-paginacion-1000 §4.2).
-- Las búsquedas, totales y opciones de filtros se calculan en SQL. Todas las
-- funciones son security invoker sobre vistas security_invoker: respetan la RLS.

-- Normaliza texto para búsqueda: minúsculas, sin acentos y con espacios colapsados
-- (equivale a normalize() de src/lib/search.ts para el español).
create or replace function public.texto_busqueda(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    lower(translate(coalesce(p, ''), 'ÁÉÍÓÚÜÑÀÈÌÒÙáéíóúüñàèìòù', 'AEIOUUNAEIOUaeiouunaeiou')),
    '\s+', ' ', 'g'))
$$;

-- Movimientos -----------------------------------------------------------------

create or replace function public.buscar_movimientos(
  p_q text default null,
  p_anio integer default null,
  p_mes integer default null,
  p_tipo bigint default null
)
returns setof public.movimientos_info
language sql
stable
security invoker
set search_path = ''
as $$
  select m.*
  from public.movimientos_info m
  where (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(m.referencia::text), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(m.descripcion), public.texto_busqueda(p_q)) > 0)
    and (p_tipo is null or m.tipo_id = p_tipo)
    and (p_anio is null or extract(year from m.fecha_movimiento) = p_anio)
    and (p_mes is null or extract(month from m.fecha_movimiento) = p_mes)
$$;

create or replace function public.resumen_movimientos(
  p_q text default null,
  p_anio integer default null,
  p_mes integer default null,
  p_tipo bigint default null
)
returns table (ingresos numeric, egresos numeric, total bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce(sum(m.importe) filter (where m.tipo_id = 1), 0),
    coalesce(sum(m.importe) filter (where m.tipo_id = 2), 0),
    count(*)
  from public.buscar_movimientos(p_q, p_anio, p_mes, p_tipo) m
$$;

create or replace function public.anios_movimientos()
returns setof integer
language sql
stable
security invoker
set search_path = ''
as $$
  select distinct extract(year from m.fecha_movimiento)::integer as anio
  from public.movimientos_info m
  where m.fecha_movimiento is not null
  order by anio desc
$$;

-- Pagos -----------------------------------------------------------------------

create or replace function public.buscar_pagos(
  p_q text default null,
  p_anio integer default null,
  p_mes integer default null,
  p_concepto text default null
)
returns setof public.pagos_info
language sql
stable
security invoker
set search_path = ''
as $$
  select p.*
  from public.pagos_info p
  where (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(p.referencia::text), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(p.concepto), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(p.direccion), public.texto_busqueda(p_q)) > 0)
    and (p_concepto is null or p.concepto = p_concepto)
    and (p_anio is null or extract(year from p.fecha_pago) = p_anio)
    and (p_mes is null or extract(month from p.fecha_pago) = p_mes)
$$;

create or replace function public.resumen_pagos(
  p_q text default null,
  p_anio integer default null,
  p_mes integer default null,
  p_concepto text default null
)
returns table (total bigint, importe numeric, extras bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*),
    coalesce(sum(p.importe), 0),
    count(*) filter (where p.tipo_pago_id = 2)
  from public.buscar_pagos(p_q, p_anio, p_mes, p_concepto) p
$$;

create or replace function public.opciones_pagos()
returns table (anios integer[], conceptos text[])
language sql
stable
security invoker
set search_path = ''
as $$
  select
    coalesce((select array_agg(a order by a desc) from (
      select distinct extract(year from p.fecha_pago)::integer as a
      from public.pagos_info p where p.fecha_pago is not null) x), '{}'),
    coalesce((select array_agg(c order by c) from (
      select distinct p.concepto as c
      from public.pagos_info p where p.concepto is not null) y), '{}')
$$;

revoke execute on function
  public.texto_busqueda(text),
  public.buscar_movimientos(text, integer, integer, bigint),
  public.resumen_movimientos(text, integer, integer, bigint),
  public.anios_movimientos(),
  public.buscar_pagos(text, integer, integer, text),
  public.resumen_pagos(text, integer, integer, text),
  public.opciones_pagos()
from public, anon;

grant execute on function
  public.texto_busqueda(text),
  public.buscar_movimientos(text, integer, integer, bigint),
  public.resumen_movimientos(text, integer, integer, bigint),
  public.anios_movimientos(),
  public.buscar_pagos(text, integer, integer, text),
  public.resumen_pagos(text, integer, integer, text),
  public.opciones_pagos()
to authenticated;
