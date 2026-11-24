-- La mensualidad no debe ser visible para los usuarios del fraccionamiento: `fraccionamientos` la exponía
-- (fraccionamientos_select + grant de select a toda la tabla). Pasa a su propia tabla, legible solo por
-- super admin y cobranza; se escribe únicamente por cobranza_actualizar_mensualidad.

create table public.fraccionamientos_mensualidad (
  fraccionamiento_id bigint primary key references public.fraccionamientos (id) on delete cascade,
  mensualidad numeric(12, 2) not null default 0 check (mensualidad >= 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);

insert into public.fraccionamientos_mensualidad (fraccionamiento_id, mensualidad)
select id, mensualidad from public.fraccionamientos where mensualidad > 0;

alter table public.fraccionamientos_mensualidad enable row level security;
create policy fraccionamientos_mensualidad_select on public.fraccionamientos_mensualidad
  for select to authenticated using ((select private.es_cobranza()));

revoke all on public.fraccionamientos_mensualidad from anon;
revoke insert, update, delete, truncate on public.fraccionamientos_mensualidad from authenticated;
grant select on public.fraccionamientos_mensualidad to authenticated;

drop trigger trg_fraccionamientos_mensualidad on public.fraccionamientos;
drop function private.fn_fraccionamientos_mensualidad();
alter table public.fraccionamientos drop column mensualidad;

-- El candado de columnas del administrador vuelve a su forma original (cobranza ya no edita fraccionamientos).
create or replace function private.fn_fraccionamientos_solo_max()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and not (select private.es_super_admin())
     and (to_jsonb(new) - 'max_residentes_app') is distinct from (to_jsonb(old) - 'max_residentes_app') then
    raise exception 'Solo puedes cambiar el máximo de residentes con acceso a la app'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.cobranza_resumen(p_id bigint default null)
returns table (
  id bigint,
  nombre text,
  activo boolean,
  mensualidad numeric,
  pendientes integer,
  vencidas integer,
  importe_pendiente numeric,
  importe_vencido numeric,
  ultimo_pago date
)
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
       join public.cuotas_plataforma c2 on c2.id = p.cuota_id where c2.fraccionamiento_id = f.id)
  from public.fraccionamientos f
  left join public.fraccionamientos_mensualidad m on m.fraccionamiento_id = f.id
  left join public.cuotas_plataforma c on c.fraccionamiento_id = f.id
  where p_id is null or f.id = p_id
  group by f.id, m.mensualidad
  order by f.nombre;
end;
$$;

create or replace function public.cobranza_actualizar_mensualidad(p_fraccionamiento_id bigint, p_mensualidad numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.exigir_cobranza();
  if p_mensualidad is null or p_mensualidad < 0 then
    raise exception 'Mensualidad inválida' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fraccionamientos where id = p_fraccionamiento_id) then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;
  insert into public.fraccionamientos_mensualidad (fraccionamiento_id, mensualidad, updated_at, updated_by)
  values (p_fraccionamiento_id, p_mensualidad, now(), (select auth.uid()))
  on conflict (fraccionamiento_id) do update
    set mensualidad = excluded.mensualidad, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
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
  select f.id, p_anio, p_mes, m.mensualidad, make_date(p_anio, p_mes, 10), (select auth.uid())
  from public.fraccionamientos f
  join public.fraccionamientos_mensualidad m on m.fraccionamiento_id = f.id
  where f.activo and m.mensualidad > 0
  on conflict (fraccionamiento_id, anio, mes) do nothing;
  get diagnostics v_creadas = row_count;

  return jsonb_build_object('creadas', v_creadas, 'omitidas', v_candidatos - v_creadas);
end;
$$;

-- No se registran pagos con fecha futura.
create or replace function public.cobranza_registrar_pago(
  p_cuota_id bigint,
  p_fecha_pago date,
  p_metodo_pago_id bigint,
  p_referencia text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuota public.cuotas_plataforma%rowtype;
  v_id bigint;
begin
  perform private.exigir_cobranza();
  select * into v_cuota from public.cuotas_plataforma where id = p_cuota_id for update;
  if not found then
    raise exception 'cuota no encontrada' using errcode = 'P0002';
  end if;
  if v_cuota.estatus <> 'pendiente' then
    raise exception 'La cuota no está pendiente' using errcode = 'P0001';
  end if;
  if p_fecha_pago is null or p_metodo_pago_id is null then
    raise exception 'Datos de pago incompletos' using errcode = '22023';
  end if;
  if p_fecha_pago > private.hoy_mx() then
    raise exception 'La fecha de pago no puede ser futura' using errcode = '22023';
  end if;

  insert into public.pagos_plataforma (cuota_id, fecha_pago, metodo_pago_id, referencia, importe, registrado_por)
  values (p_cuota_id, p_fecha_pago, p_metodo_pago_id, nullif(btrim(p_referencia), ''), v_cuota.importe,
    (select auth.uid()))
  returning id into v_id;
  update public.cuotas_plataforma set estatus = 'pagado' where id = p_cuota_id;
  return v_id;
end;
$$;
