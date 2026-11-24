-- Día de vencimiento de las mensualidades por fraccionamiento (1..28, por defecto 5). Solo el super admin lo
-- cambia (junto con la mensualidad). Las cuotas ya generadas conservan su vencimiento.

alter table public.fraccionamientos_mensualidad
  add column dia_vencimiento smallint not null default 5,
  add constraint fraccionamientos_mensualidad_dia_check check (dia_vencimiento between 1 and 28);

-- Fraccionamientos sin fila: el día por defecto se toma con coalesce(…, 5) en las funciones.

drop function public.cobranza_actualizar_mensualidad(bigint, numeric);
create function public.cobranza_actualizar_mensualidad(
  p_fraccionamiento_id bigint,
  p_mensualidad numeric,
  p_dia_vencimiento smallint default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.es_super_admin_estricto()) then
    raise exception 'Solo el super admin puede cambiar la mensualidad' using errcode = '42501';
  end if;
  if p_mensualidad is null or p_mensualidad < 0 then
    raise exception 'Mensualidad inválida' using errcode = '22023';
  end if;
  if p_dia_vencimiento is not null and p_dia_vencimiento not between 1 and 28 then
    raise exception 'El día de vencimiento debe estar entre 1 y 28' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fraccionamientos where id = p_fraccionamiento_id) then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;
  insert into public.fraccionamientos_mensualidad (fraccionamiento_id, mensualidad, dia_vencimiento, updated_at, updated_by)
  values (p_fraccionamiento_id, p_mensualidad, coalesce(p_dia_vencimiento, 5), now(), (select auth.uid()))
  on conflict (fraccionamiento_id) do update
    set mensualidad = excluded.mensualidad,
        dia_vencimiento = coalesce(p_dia_vencimiento, public.fraccionamientos_mensualidad.dia_vencimiento),
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
end;
$$;
revoke execute on function public.cobranza_actualizar_mensualidad(bigint, numeric, smallint) from public, anon;
grant execute on function public.cobranza_actualizar_mensualidad(bigint, numeric, smallint) to authenticated;

create or replace function public.cobranza_crear_cuota(p_fraccionamiento_id bigint, p_anio integer, p_mes integer)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importe numeric;
  v_dia smallint;
  v_id bigint;
begin
  perform private.exigir_cobranza();
  if p_anio is null or p_anio not between 2000 and 2100 or p_mes is null or p_mes not between 1 and 12 then
    raise exception 'Periodo inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fraccionamientos where id = p_fraccionamiento_id) then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;

  select mensualidad, dia_vencimiento into v_importe, v_dia
  from public.fraccionamientos_mensualidad where fraccionamiento_id = p_fraccionamiento_id;
  if v_importe is null or v_importe <= 0 then
    raise exception 'El fraccionamiento no tiene mensualidad' using errcode = '22023';
  end if;

  insert into public.cuotas_plataforma (fraccionamiento_id, anio, mes, importe, fecha_vencimiento, created_by)
  values (p_fraccionamiento_id, p_anio, p_mes, v_importe, make_date(p_anio, p_mes, coalesce(v_dia, 5)), (select auth.uid()))
  on conflict (fraccionamiento_id, anio, mes) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Ya existe la cuota de ese mes' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

create or replace function public.cobranza_generar_cuotas(p_anio integer, p_mes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidatos integer;
  v_creadas integer;
begin
  perform private.exigir_cobranza();
  if p_anio is null or p_anio not between 2000 and 2100 or p_mes is null or p_mes not between 1 and 12 then
    raise exception 'Periodo inválido' using errcode = '22023';
  end if;

  select count(*) into v_candidatos
  from public.fraccionamientos f
  join public.fraccionamientos_mensualidad m on m.fraccionamiento_id = f.id
  where f.activo and m.mensualidad > 0;

  insert into public.cuotas_plataforma (fraccionamiento_id, anio, mes, importe, fecha_vencimiento, created_by)
  select f.id, p_anio, p_mes, m.mensualidad, make_date(p_anio, p_mes, m.dia_vencimiento), (select auth.uid())
  from public.fraccionamientos f
  join public.fraccionamientos_mensualidad m on m.fraccionamiento_id = f.id
  where f.activo and m.mensualidad > 0
  on conflict (fraccionamiento_id, anio, mes) do nothing;
  get diagnostics v_creadas = row_count;

  return jsonb_build_object('creadas', v_creadas, 'omitidas', v_candidatos - v_creadas);
end;
$$;

-- Resumen con el día de vencimiento (nueva columna al final).
drop function public.cobranza_resumen(bigint);
create function public.cobranza_resumen(p_id bigint default null)
returns table(id bigint, nombre text, activo boolean, mensualidad numeric, pendientes integer, vencidas integer,
  importe_pendiente numeric, importe_vencido numeric, ultimo_pago date, dia_vencimiento smallint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.exigir_cobranza();
  return query
  select f.id, f.nombre, f.activo, coalesce(m.mensualidad, 0),
    count(c.id) filter (where c.estatus = 'pendiente')::integer,
    count(c.id) filter (where c.estatus = 'pendiente' and c.fecha_vencimiento < private.hoy_mx())::integer,
    coalesce(sum(c.importe) filter (where c.estatus = 'pendiente'), 0),
    coalesce(sum(c.importe) filter (where c.estatus = 'pendiente' and c.fecha_vencimiento < private.hoy_mx()), 0),
    (select max(p.fecha_pago) from public.pagos_plataforma p
       join public.cuotas_plataforma c2 on c2.id = p.cuota_id where c2.fraccionamiento_id = f.id),
    coalesce(m.dia_vencimiento, 5::smallint)
  from public.fraccionamientos f
  left join public.fraccionamientos_mensualidad m on m.fraccionamiento_id = f.id
  left join public.cuotas_plataforma c on c.fraccionamiento_id = f.id
  where p_id is null or f.id = p_id
  group by f.id, m.mensualidad, m.dia_vencimiento
  order by f.nombre;
end;
$$;
revoke execute on function public.cobranza_resumen(bigint) from public, anon;
grant execute on function public.cobranza_resumen(bigint) to authenticated;
