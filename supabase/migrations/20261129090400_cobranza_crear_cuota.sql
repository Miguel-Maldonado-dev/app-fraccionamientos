-- Cuota individual: la mensualidad de un mes para un solo fraccionamiento (además de "Generar cuotas"
-- para todos). Importe por defecto = su mensualidad; se puede indicar otro (p. ej. un mes prorrateado).
create function public.cobranza_crear_cuota(
  p_fraccionamiento_id bigint,
  p_anio integer,
  p_mes integer,
  p_importe numeric default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_importe numeric;
  v_id bigint;
begin
  perform private.exigir_cobranza();
  if p_anio is null or p_anio not between 2000 and 2100 or p_mes is null or p_mes not between 1 and 12 then
    raise exception 'Periodo inválido' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fraccionamientos where id = p_fraccionamiento_id) then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;

  v_importe := coalesce(
    p_importe,
    (select mensualidad from public.fraccionamientos_mensualidad where fraccionamiento_id = p_fraccionamiento_id)
  );
  if v_importe is null or v_importe <= 0 then
    raise exception 'El importe debe ser mayor a cero' using errcode = '22023';
  end if;

  insert into public.cuotas_plataforma (fraccionamiento_id, anio, mes, importe, fecha_vencimiento, created_by)
  values (p_fraccionamiento_id, p_anio, p_mes, round(v_importe, 2), make_date(p_anio, p_mes, 10), (select auth.uid()))
  on conflict (fraccionamiento_id, anio, mes) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception 'Ya existe la cuota de ese mes' using errcode = 'P0001';
  end if;
  return v_id;
end;
$$;

revoke execute on function public.cobranza_crear_cuota(bigint, integer, integer, numeric) from public, anon;
grant execute on function public.cobranza_crear_cuota(bigint, integer, integer, numeric) to authenticated;
