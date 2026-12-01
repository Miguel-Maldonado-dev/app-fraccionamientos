-- Revisión final de pagos en línea:
-- * I1: la suma de las cuotas congeladas se compara en centavos (cada importe redondeado a 2 decimales);
-- * I3: solo el super admin estricto conecta, desconecta o cambia stripe_cuentas desde la consola
--   (soporte conserva la lectura). El administrador sigue cambiando solo comision_a_cargo.

drop policy stripe_cuentas_insert on public.stripe_cuentas;
drop policy stripe_cuentas_delete on public.stripe_cuentas;
drop policy stripe_cuentas_update on public.stripe_cuentas;
create policy stripe_cuentas_insert on public.stripe_cuentas
  for insert to authenticated with check ((select private.es_super_admin_estricto()));
create policy stripe_cuentas_delete on public.stripe_cuentas
  for delete to authenticated using ((select private.es_super_admin_estricto()));
create policy stripe_cuentas_update on public.stripe_cuentas
  for update to authenticated
  using (
    (select private.es_super_admin_estricto())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  )
  with check (
    (select private.es_super_admin_estricto())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

create or replace function private.fn_stripe_cuentas_solo_comision()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null
     and not (select private.es_super_admin_estricto())
     and (to_jsonb(new) - 'comision_a_cargo' - 'updated_at')
         is distinct from (to_jsonb(old) - 'comision_a_cargo' - 'updated_at') then
    raise exception 'Solo puedes cambiar quién paga la comisión' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.registrar_pago_en_linea(p_intento_id bigint, p_payment_intent text)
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

  -- Comisión absorbida por el fraccionamiento (comision = 0): egreso estimado con IVA.
  if v_int.comision = 0 then
    -- Tarifa congelada en el intento, no la vigente.
    v_comision := round(v_int.total * v_int.tarifa_pct * 1.16 + v_int.tarifa_fijo * 1.16, 2);
    if v_comision > 0 then
      insert into public.movimientos_financieros (
        fraccionamiento_id, tipo_id, descripcion, importe, metodo_pago_id, user_id, fecha_movimiento
      ) values (
        v_int.fraccionamiento_id, 2, 'Comisión de pago en línea', v_comision, v_metodo, v_int.user_id, v_hoy
      );
    end if;
  end if;

  update public.pagos_en_linea
    set estado = 'pagado', payment_intent_id = p_payment_intent, pagado_at = now(), detalle = null
    where id = v_int.id;

  select coalesce(jsonb_agg(jsonb_build_object('pago_id', p.id, 'cuota_id', p.cuota_id) order by p.id), '[]')
    into v_pagos from public.pagos p where p.pago_en_linea_id = v_int.id;
  return jsonb_build_object('estado', 'pagado', 'pagos', v_pagos, 'detalle', null);
end;
$$;

revoke all on function public.registrar_pago_en_linea(bigint, text) from public, anon, authenticated;
grant execute on function public.registrar_pago_en_linea(bigint, text) to service_role;
