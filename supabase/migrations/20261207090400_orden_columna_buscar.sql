-- Las RPC buscar_* devuelven además `orden` (row_number por dirección natural e id) para que el
-- cliente pagine con `.order('orden')` sin depender del orden interno de la función.
-- Cambia el tipo de retorno: drop + create, con la misma seguridad y los mismos permisos.
-- resumen_cuotas_periodo y resumen_domicilios siguen llamándolas (el cuerpo SQL no crea dependencia).

drop function public.buscar_cuotas_periodo(integer, integer, text, text);
drop function public.buscar_domicilios(text, text, text, text);
drop function public.buscar_residentes(text, bigint);

create function public.buscar_cuotas_periodo(
  p_anio integer,
  p_mes integer,
  p_estatus text default null,
  p_q text default null
)
returns table (
  id bigint, domicilio_id bigint, direccion text, residente_principal text, periodo text, anio bigint, mes bigint,
  concepto_id bigint, concepto text, monto_recargo numeric, monto_descuento numeric, importe_cuota numeric,
  importe_base numeric, fecha_vencimiento date, fecha_vencimiento_formated text, estatus text, estatus_calculado text,
  created_at timestamptz, cancelada_en timestamptz, motivo_cancelacion text, cancelada_por_nombre text,
  orden bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.*, row_number() over (order by c.direccion collate public.natural_es, c.id)
  from public.cuotas_info c
  where c.anio = p_anio
    and c.mes = p_mes
    -- Mismo criterio que estatusVisible(): el calculado ('En gracia') o, si falta, el almacenado.
    and (p_estatus is null or coalesce(c.estatus_calculado, c.estatus) = p_estatus)
    and (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(c.direccion), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(c.residente_principal), public.texto_busqueda(p_q)) > 0)
$$;

-- p_tipo_cuota = '__sin_tipo__': domicilios sin tipo de cuota. p_acceso = 'manual': con ajuste manual.
create function public.buscar_domicilios(
  p_q text default null,
  p_estatus text default null,
  p_tipo_cuota text default null,
  p_acceso text default null
)
returns table (
  id bigint, direccion text, fecha_alta date, observaciones text, residente_principal text, id_concepto bigint,
  tipo_cuota text, medios public.medio_acceso[], estatus text, acceso text, acceso_manual boolean,
  orden bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.*, row_number() over (order by d.direccion collate public.natural_es, d.id)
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
$$;

create function public.buscar_residentes(
  p_q text default null,
  p_domicilio_id bigint default null
)
returns table (
  id bigint, created_at timestamptz, domicilio_id bigint, es_principal boolean, fraccionamiento_id bigint,
  nombre text, telefono text, user_id uuid, direccion text,
  orden bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select r.id, r.created_at, r.domicilio_id, r.es_principal, r.fraccionamiento_id, r.nombre, r.telefono,
         r.user_id, d.direccion,
         row_number() over (order by d.direccion collate public.natural_es, r.id)
  from public.residentes r
  left join public.domicilios d on d.id = r.domicilio_id
  where (p_domicilio_id is null or r.domicilio_id = p_domicilio_id)
    and (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(r.nombre), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(r.telefono), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(d.direccion), public.texto_busqueda(p_q)) > 0)
$$;

revoke execute on function
  public.buscar_cuotas_periodo(integer, integer, text, text),
  public.buscar_domicilios(text, text, text, text),
  public.buscar_residentes(text, bigint)
from public, anon;

grant execute on function
  public.buscar_cuotas_periodo(integer, integer, text, text),
  public.buscar_domicilios(text, text, text, text),
  public.buscar_residentes(text, bigint)
to authenticated;
