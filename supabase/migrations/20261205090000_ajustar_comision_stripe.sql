-- Ajuste posterior de la comisión real de Stripe: si al registrar el pago no se obtuvo
-- (comision_stripe null), ajustar_comision_stripe la guarda después y deja el egreso de comisión
-- igual al que la regla de registrar_pago_en_linea habría generado con la real.

alter table public.movimientos_financieros
  add column pago_en_linea_id bigint references public.pagos_en_linea (id) on delete set null;
comment on column public.movimientos_financieros.pago_en_linea_id is
  'Intento de pago en línea cuya comisión de Stripe origina este egreso (null en los demás movimientos).';
create index movimientos_financieros_pago_en_linea_id_idx
  on public.movimientos_financieros (pago_en_linea_id) where pago_en_linea_id is not null;

-- Egresos de comisión ya existentes: se ligan por la descripción con la referencia de sus pagos.
update public.movimientos_financieros m
  set pago_en_linea_id = pel.id
  from public.pagos_en_linea pel
  where m.pago_en_linea_id is null and m.tipo_id = 2
    and m.fraccionamiento_id = pel.fraccionamiento_id
    and pel.estado = 'pagado'
    and exists (select 1 from public.pagos p where p.pago_en_linea_id = pel.id)
    and m.descripcion = 'Comisión por pago en línea · Pago referencia: ' ||
      (select string_agg(p.referencia::text, ', ' order by p.id) from public.pagos p where p.pago_en_linea_id = pel.id);

-- Misma firma y permisos; ahora el egreso lleva pago_en_linea_id.
create or replace function public.registrar_pago_en_linea(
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
      fraccionamiento_id, tipo_id, descripcion, importe, metodo_pago_id, user_id, fecha_movimiento, pago_en_linea_id
    ) values (
      v_int.fraccionamiento_id, 2,
      'Comisión por pago en línea' || coalesce(' · Pago referencia: ' || v_refs, ''),
      v_comision, v_metodo, v_int.user_id, v_hoy, v_int.id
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

create function public.ajustar_comision_stripe(p_intento_id bigint, p_comision_stripe numeric)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_int public.pagos_en_linea%rowtype;
  v_comision numeric;
  v_mov_id bigint;
  v_anterior numeric;
  v_refs text;
  v_desc text;
  v_metodo bigint;
begin
  select * into v_int from public.pagos_en_linea where id = p_intento_id for update;
  if not found or v_int.estado <> 'pagado' or v_int.comision_stripe is not null or p_comision_stripe is null then
    return jsonb_build_object('ajustado', false);
  end if;

  update public.pagos_en_linea set comision_stripe = round(p_comision_stripe, 2) where id = v_int.id;

  v_comision := case when v_int.comision = 0 then round(p_comision_stripe, 2)
                     else round(p_comision_stripe - v_int.comision, 2) end;

  select string_agg(p.referencia::text, ', ' order by p.id) into v_refs
    from public.pagos p where p.pago_en_linea_id = v_int.id;
  v_desc := 'Comisión por pago en línea' || coalesce(' · Pago referencia: ' || v_refs, '');

  -- Egreso que ya generó el registro (absorbida: con la estimada). Con la comisión del residente y
  -- sin real no se generó ninguno.
  select m.id, m.importe into v_mov_id, v_anterior
    from public.movimientos_financieros m
    where m.pago_en_linea_id = v_int.id and m.tipo_id = 2
    order by m.id limit 1 for update;
  if v_mov_id is null and v_refs is not null then
    select m.id, m.importe into v_mov_id, v_anterior
      from public.movimientos_financieros m
      where m.pago_en_linea_id is null and m.tipo_id = 2
        and m.fraccionamiento_id = v_int.fraccionamiento_id and m.descripcion = v_desc
      order by m.id limit 1 for update;
  end if;

  if v_mov_id is not null then
    if v_comision > 0 then
      update public.movimientos_financieros set importe = v_comision, pago_en_linea_id = v_int.id
        where id = v_mov_id;
      return jsonb_build_object('ajustado', true, 'accion', 'actualizado', 'movimiento_id', v_mov_id,
                                'importe_anterior', v_anterior, 'importe', v_comision);
    end if;
    delete from public.movimientos_financieros where id = v_mov_id;
    return jsonb_build_object('ajustado', true, 'accion', 'eliminado', 'movimiento_id', v_mov_id,
                              'importe_anterior', v_anterior, 'importe', 0);
  end if;

  if v_comision > 0 then
    select id into strict v_metodo from public.metodos_pago where name = 'Tarjeta (en línea)';
    insert into public.movimientos_financieros (
      fraccionamiento_id, tipo_id, descripcion, importe, metodo_pago_id, user_id, fecha_movimiento, pago_en_linea_id
    ) values (
      v_int.fraccionamiento_id, 2, v_desc, v_comision, v_metodo, v_int.user_id,
      coalesce((v_int.pagado_at at time zone 'America/Mexico_City')::date, private.hoy_mx()), v_int.id
    ) returning id into v_mov_id;
    return jsonb_build_object('ajustado', true, 'accion', 'creado', 'movimiento_id', v_mov_id, 'importe', v_comision);
  end if;
  return jsonb_build_object('ajustado', true, 'accion', 'sin_egreso', 'importe', 0);
end;
$$;

revoke all on function public.ajustar_comision_stripe(bigint, numeric) from public, anon, authenticated;
grant execute on function public.ajustar_comision_stripe(bigint, numeric) to service_role;
