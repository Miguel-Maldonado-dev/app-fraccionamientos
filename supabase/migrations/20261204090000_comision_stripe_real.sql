-- Comisión real de Stripe: el webhook/conciliación leen balance_transaction.fee del cobro y lo pasan a
-- registrar_pago_en_linea. Se guarda en el intento y el egreso de comisión usa la real (la estimada solo
-- si no llegó). Si el residente pagó la comisión, el egreso es lo que Stripe cobró de más.

alter table public.pagos_en_linea add column comision_stripe numeric(12,2);
comment on column public.pagos_en_linea.comision_stripe is
  'Comisión real cobrada por Stripe (balance_transaction.fee, con IVA), en pesos. Null si no se obtuvo.';

drop function public.registrar_pago_en_linea(bigint, text);

create function public.registrar_pago_en_linea(
  p_intento_id bigint, p_payment_intent text, p_comision_stripe numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_int public.pagos_en_linea%rowtype;
  v_metodo bigint;
  v_hoy date := private.hoy_mx();
  v_fracc_nombre text;
  v_item jsonb;
  v_cuota_id bigint;
  v_importe numeric;
  v_cuota record;
  v_anotadas text[] := '{}';
  v_pendientes jsonb := '[]';
  v_pago_id bigint;
  v_pagos jsonb := '[]';
  v_recargo numeric;
  v_descuento numeric;
  v_comision numeric;
  v_refs text;
begin
  select * into v_int from public.pagos_en_linea where id = p_intento_id for update;
  if not found then
    raise exception 'No existe el intento de pago %', p_intento_id using errcode = 'P0002';
  end if;

  if v_int.estado in ('pagado', 'revisar') then
    return jsonb_build_object(
      'estado', v_int.estado,
      'pagos', coalesce((select jsonb_agg(jsonb_build_object('pago_id', p.id, 'cuota_id', p.cuota_id) order by p.id)
                         from public.pagos p where p.pago_en_linea_id = v_int.id), '[]'::jsonb),
      'detalle', v_int.detalle);
  end if;

  select id into strict v_metodo from public.metodos_pago where name = 'Tarjeta (en línea)';
  select nombre into v_fracc_nombre from public.fraccionamientos where id = v_int.fraccionamiento_id;

  -- Forma del intento: sin cuotas repetidas y con importes que suman el del intento.
  -- Nunca se lanza una excepción aquí: Stripe reintentaría el webhook sin fin.
  if (select count(*) <> count(distinct e ->> 'cuota_id') from jsonb_array_elements(v_int.cuotas) e) then
    v_anotadas := v_anotadas || 'El intento tiene cuotas repetidas'::text;
  end if;
  -- Se comparan centavos: cada importe redondeado a 2 decimales (como la línea de Checkout).
  if (select coalesce(sum(round((e ->> 'importe')::numeric, 2)), 0) from jsonb_array_elements(v_int.cuotas) e) <> round(v_int.importe, 2) then
    v_anotadas := v_anotadas || 'La suma de las cuotas no coincide con el importe del intento'::text;
  end if;

  -- Revisión de cada cuota (con bloqueo) antes de insertar nada.
  for v_item in select * from jsonb_array_elements(v_int.cuotas) loop
    v_cuota_id := (v_item ->> 'cuota_id')::bigint;
    v_importe := (v_item ->> 'importe')::numeric;

    if exists (select 1 from public.pagos p
               where p.cuota_id = v_cuota_id and p.pago_en_linea_id = v_int.id) then
      continue; -- ya registrada por este intento
    end if;

    select c.id, c.estatus_id, c.domicilio_id into v_cuota
      from public.cuotas c
      where c.id = v_cuota_id and c.fraccionamiento_id = v_int.fraccionamiento_id
      for update;

    if v_int.domicilio_id is null or v_cuota.id is null or v_cuota.domicilio_id <> v_int.domicilio_id then
      v_anotadas := v_anotadas || format('Cuota %s: el domicilio o la cuota ya no existe', v_cuota_id);
    elsif v_cuota.estatus_id = 4 then
      v_anotadas := v_anotadas || format('Cuota %s: cancelada', v_cuota_id);
    elsif v_cuota.estatus_id = 2
          or exists (select 1 from public.pagos p where p.cuota_id = v_cuota_id) then
      v_anotadas := v_anotadas || format('Cuota %s: ya estaba pagada por otro medio', v_cuota_id);
    else
      v_pendientes := v_pendientes || jsonb_build_array(v_item);
    end if;
  end loop;

  if cardinality(v_anotadas) > 0 then
    update public.pagos_en_linea
      set estado = 'revisar',
          payment_intent_id = p_payment_intent,
          detalle = array_to_string(v_anotadas, E'\n')
      where id = v_int.id;
    return jsonb_build_object('estado', 'revisar', 'pagos', '[]'::jsonb,
                              'detalle', array_to_string(v_anotadas, E'\n'));
  end if;

  for v_item in select * from jsonb_array_elements(v_pendientes) loop
    v_cuota_id := (v_item ->> 'cuota_id')::bigint;
    v_importe := (v_item ->> 'importe')::numeric;
    -- Recargo y descuento congelados al crear la sesión; cuotas_info solo da los textos.
    v_recargo := coalesce((v_item ->> 'recargo')::numeric, 0);
    v_descuento := coalesce((v_item ->> 'descuento')::numeric, 0);
    select * into v_cuota from public.cuotas_info ci where ci.id = v_cuota_id;

    insert into public.pagos (
      fraccionamiento_id, domicilio_id, cuota_id, concepto_id, fecha_pago, metodo_pago_id,
      user_id, importe, recibo, pago_en_linea_id
    ) values (
      v_int.fraccionamiento_id, v_int.domicilio_id, v_cuota_id, v_cuota.concepto_id, v_hoy, v_metodo,
      v_int.user_id, v_importe,
      jsonb_strip_nulls(jsonb_build_object(
        'v', 1,
        'fraccionamiento', coalesce(v_fracc_nombre, ''),
        'direccion', coalesce(v_cuota.direccion, ''),
        'residente', coalesce(nullif(v_cuota.residente_principal, ''), 'Sin información'),
        'concepto', coalesce(v_cuota.concepto, ''),
        'periodo', nullif(v_cuota.periodo, ''),
        'fechaVencimiento', to_char(v_cuota.fecha_vencimiento, 'DD/MM/YYYY'),
        'fechaPago', to_char(v_hoy, 'DD/MM/YYYY'),
        'subtotal', round(v_importe - v_recargo + v_descuento, 2),
        'recargo', case when v_recargo > 0 then v_recargo end,
        'descuento', case when v_descuento > 0 then v_descuento end,
        'total', v_importe,
        'stripe', jsonb_build_object('payment_intent', p_payment_intent)
      )),
      v_int.id
    ) returning id into v_pago_id;

    update public.cuotas set estatus_id = 2 where id = v_cuota_id;
  end loop;

  -- Egreso de comisión. Con la comisión real de Stripe (p_comision_stripe, ya con IVA):
  --  * absorbida por el fraccionamiento (comision = 0): la real, o la estimada con IVA si no llegó;
  --  * pagada por el residente: solo lo que Stripe cobró de más sobre lo sumado al residente.
  if v_int.comision = 0 then
    -- Tarifa congelada en el intento, no la vigente.
    v_comision := coalesce(round(p_comision_stripe, 2),
                           round(v_int.total * v_int.tarifa_pct * 1.16 + v_int.tarifa_fijo * 1.16, 2));
  elsif p_comision_stripe is not null then
    v_comision := round(p_comision_stripe - v_int.comision, 2);
  else
    v_comision := 0;
  end if;
  if v_comision > 0 then
    -- La descripción lleva la referencia de los pagos (la misma del ingreso "Pago referencia: …")
    -- para saber de qué cobro salió la comisión.
    select string_agg(p.referencia::text, ', ' order by p.id) into v_refs
      from public.pagos p where p.pago_en_linea_id = v_int.id;
    insert into public.movimientos_financieros (
      fraccionamiento_id, tipo_id, descripcion, importe, metodo_pago_id, user_id, fecha_movimiento
    ) values (
      v_int.fraccionamiento_id, 2,
      'Comisión por pago en línea' || coalesce(' · Pago referencia: ' || v_refs, ''),
      v_comision, v_metodo, v_int.user_id, v_hoy
    );
  end if;

  update public.pagos_en_linea
    set estado = 'pagado', payment_intent_id = p_payment_intent, pagado_at = now(), detalle = null,
        comision_stripe = round(p_comision_stripe, 2)
    where id = v_int.id;

  select coalesce(jsonb_agg(jsonb_build_object('pago_id', p.id, 'cuota_id', p.cuota_id) order by p.id), '[]')
    into v_pagos from public.pagos p where p.pago_en_linea_id = v_int.id;
  return jsonb_build_object('estado', 'pagado', 'pagos', v_pagos, 'detalle', null);
end;
$$;

revoke all on function public.registrar_pago_en_linea(bigint, text, numeric) from public, anon, authenticated;
grant execute on function public.registrar_pago_en_linea(bigint, text, numeric) to service_role;

-- Reporte: comisión real cuando existe y columna nueva con lo absorbido (cuadra con los egresos).
create or replace view public.reporte_pagos_en_linea with (security_invoker = on) as
with intentos as (
  select pel.*,
    -- Comisión del intento: la real de Stripe si se obtuvo; si no, como antes (absorbida: la
    -- estimada con IVA; del residente: la que se le sumó).
    coalesce(pel.comision_stripe, case when pel.comision = 0
      then round(pel.total * pel.tarifa_pct * 1.16 + pel.tarifa_fijo * 1.16, 2)
      else pel.comision end) as comision_intento,
    -- Lo que absorbe el fraccionamiento (= egreso de registrar_pago_en_linea).
    case when pel.comision = 0
      then coalesce(pel.comision_stripe, round(pel.total * pel.tarifa_pct * 1.16 + pel.tarifa_fijo * 1.16, 2))
      else greatest(coalesce(pel.comision_stripe - pel.comision, 0), 0) end as comision_absorbida_intento,
    case when pel.comision = 0 then 'fraccionamiento' else 'residente' end as comision_a_cargo,
    (select r.nombre from public.residentes r
      where r.user_id = pel.user_id and r.domicilio_id = pel.domicilio_id
      order by r.es_principal desc nulls last, r.id limit 1) as nombre_residente
  from public.pagos_en_linea pel
  where pel.estado in ('pagado', 'revisar')
    and pel.fraccionamiento_id = (select private.fraccionamiento_actual())
    and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
)
select
  'p' || p.id as clave,
  i.id as intento_id,
  p.id as pago_id,
  i.fraccionamiento_id,
  i.estado,
  p.fecha_pago,
  i.domicilio_id,
  d.direccion,
  coalesce(i.nombre_residente, 'Residente eliminado') as residente,
  ci.concepto,
  ci.periodo,
  p.importe,
  -- La comisión va una sola vez, en el primer pago del intento.
  case when row_number() over (partition by i.id order by p.id) = 1 then i.comision_intento end as comision,
  i.comision_a_cargo,
  coalesce(i.payment_intent_id, p.recibo #>> '{stripe,payment_intent}') as payment_intent_id,
  i.detalle,
  case when row_number() over (partition by i.id order by p.id) = 1 then i.comision_absorbida_intento end as comision_absorbida
from intentos i
  join public.pagos p on p.pago_en_linea_id = i.id
  left join public.domicilios d on d.id = i.domicilio_id
  left join public.cuotas_info ci on ci.id = p.cuota_id
where i.estado = 'pagado'
union all
select
  'i' || i.id,
  i.id,
  null::bigint,
  i.fraccionamiento_id,
  i.estado,
  (coalesce(i.pagado_at, i.created_at) at time zone 'America/Mexico_City')::date,
  i.domicilio_id,
  d.direccion,
  coalesce(i.nombre_residente, 'Residente eliminado'),
  null::text,
  null::text,
  i.importe,
  i.comision_intento,
  i.comision_a_cargo,
  i.payment_intent_id,
  i.detalle,
  null::numeric
from intentos i
  left join public.domicilios d on d.id = i.domicilio_id
where i.estado = 'revisar';

revoke all on public.reporte_pagos_en_linea from anon, authenticated;
grant select on public.reporte_pagos_en_linea to authenticated, service_role;
