-- Correcciones finales de paginación (revisión final, I2 e I3).
-- 1. Filtros de periodo de Movimientos y Pagos como rango de fechas [inicio, fin) (sargable).
-- 2. Índices compuestos por fraccionamiento y fecha/periodo.
-- 3. buscar_cuotas_periodo y buscar_domicilios listan sus columnas de forma explícita: si la vista
--    gana columnas, la función sigue devolviendo las mismas. Mismo tipo de retorno: create or replace
--    conserva seguridad (invoker) y permisos.

-- 1. Rango de fechas ------------------------------------------------------------------------------
-- Con año: [1-ene, 1-ene siguiente) o [1-mes, 1-mes siguiente). Solo mes (sin año): extract.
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
    and (p_anio is null
         or (m.fecha_movimiento >= make_date(p_anio, coalesce(p_mes, 1), 1)
             and m.fecha_movimiento < make_date(p_anio, coalesce(p_mes, 1), 1)
                                      + case when p_mes is null then interval '1 year' else interval '1 month' end))
    and (p_mes is null or p_anio is not null or extract(month from m.fecha_movimiento) = p_mes)
$$;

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
    and (p_anio is null
         or (p.fecha_pago >= make_date(p_anio, coalesce(p_mes, 1), 1)
             and p.fecha_pago < make_date(p_anio, coalesce(p_mes, 1), 1)
                                + case when p_mes is null then interval '1 year' else interval '1 month' end))
    and (p_mes is null or p_anio is not null or extract(month from p.fecha_pago) = p_mes)
$$;

-- 2. Índices --------------------------------------------------------------------------------------
create index if not exists movimientos_financieros_fracc_fecha_idx
  on public.movimientos_financieros (fraccionamiento_id, fecha_movimiento);
create index if not exists pagos_fracc_fecha_pago_idx
  on public.pagos (fraccionamiento_id, fecha_pago);
create index if not exists cuotas_fracc_anio_mes_idx
  on public.cuotas (fraccionamiento_id, anio, mes);

-- 3. Columnas explícitas --------------------------------------------------------------------------
create or replace function public.buscar_cuotas_periodo(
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
  select c.id, c.domicilio_id, c.direccion, c.residente_principal, c.periodo, c.anio, c.mes,
         c.concepto_id, c.concepto, c.monto_recargo, c.monto_descuento, c.importe_cuota,
         c.importe_base, c.fecha_vencimiento, c.fecha_vencimiento_formated, c.estatus, c.estatus_calculado,
         c.created_at, c.cancelada_en, c.motivo_cancelacion, c.cancelada_por_nombre,
         row_number() over (order by c.direccion collate public.natural_es, c.id)
  from public.cuotas_info c
  where c.anio = p_anio
    and c.mes = p_mes
    -- Mismo criterio que estatusVisible(): el calculado ('En gracia') o, si falta, el almacenado.
    and (p_estatus is null or coalesce(c.estatus_calculado, c.estatus) = p_estatus)
    and (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(c.direccion), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(c.residente_principal), public.texto_busqueda(p_q)) > 0)
$$;

create or replace function public.buscar_domicilios(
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
  select d.id, d.direccion, d.fecha_alta, d.observaciones, d.residente_principal, d.id_concepto,
         d.tipo_cuota, d.medios, d.estatus, d.acceso, d.acceso_manual,
         row_number() over (order by d.direccion collate public.natural_es, d.id)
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

comment on view public.cuotas_info is
  'Si cambias las columnas, revisa public.buscar_cuotas_periodo (columnas explícitas) y la prueba 122.';
comment on view public.domicilios_info is
  'Si cambias las columnas, revisa public.buscar_domicilios (columnas explícitas) y la prueba 122.';
