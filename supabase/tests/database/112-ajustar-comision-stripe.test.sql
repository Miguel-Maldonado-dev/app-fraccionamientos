begin;
select plan(16);

select tests.crear_escenario();
select tests.crear_datos_negocio();

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300003001@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values (tests.uid('3300003001@auth.internal'), '3300003001');

select set_config('t.dom', (select id::text from public.domicilios where direccion = 'Calle A 1'), true);
select set_config('t.c1', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint limit 1), true);
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2027, m, make_date(2027, m, 10), 1, concepto_id, 500
  from public.cuotas, (values (1), (2), (3), (4)) v(m) where id = current_setting('t.c1')::bigint;

-- A: absorbe; R: residente con real > comisión; S: residente con real <= comisión; N: abierto.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300003001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', c.id, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, v.com, 500 + v.com, 'acct_T', v.ses, 0.036, 3.00
  from public.cuotas c join (values (1, 0::numeric, 'cs_ajA'), (2, 22.85, 'cs_ajR'), (3, 22.85, 'cs_ajS'), (4, 0::numeric, 'cs_ajN')) v(mes, com, ses)
    on v.mes = c.mes
  where c.domicilio_id = current_setting('t.dom')::bigint and c.anio = 2027;
select set_config('t.a', (select id::text from public.pagos_en_linea where sesion_id = 'cs_ajA'), true);
select set_config('t.r', (select id::text from public.pagos_en_linea where sesion_id = 'cs_ajR'), true);
select set_config('t.s', (select id::text from public.pagos_en_linea where sesion_id = 'cs_ajS'), true);
select set_config('t.n', (select id::text from public.pagos_en_linea where sesion_id = 'cs_ajN'), true);

select public.registrar_pago_en_linea(current_setting('t.a')::bigint, 'pi_ajA');
select public.registrar_pago_en_linea(current_setting('t.r')::bigint, 'pi_ajR');
select public.registrar_pago_en_linea(current_setting('t.s')::bigint, 'pi_ajS');

create temp view egresos as
  select pago_en_linea_id, importe from public.movimientos_financieros
  where tipo_id = 2 and pago_en_linea_id in (current_setting('t.a')::bigint, current_setting('t.r')::bigint,
                                             current_setting('t.s')::bigint, current_setting('t.n')::bigint);

-- 500 * 0.036 * 1.16 + 3 * 1.16 = 24.36
select is((select array_agg(importe) from egresos where pago_en_linea_id = current_setting('t.a')::bigint),
  array[24.36]::numeric[], 'registro absorbido: egreso estimado ligado al intento');
select is((select count(*) from egresos where pago_en_linea_id <> current_setting('t.a')::bigint), 0::bigint,
  'registro del residente sin real: sin egreso');

select is(public.ajustar_comision_stripe(current_setting('t.a')::bigint, 21.37) ->> 'accion', 'actualizado', 'absorbe: actualiza');
select is((select array_agg(importe) from egresos where pago_en_linea_id = current_setting('t.a')::bigint),
  array[21.37]::numeric[], 'absorbe: estimado -> real, sin duplicar');
select is((select comision_stripe from public.pagos_en_linea where id = current_setting('t.a')::bigint), 21.37, 'absorbe: guarda la real');

select is(public.ajustar_comision_stripe(current_setting('t.r')::bigint, 30.00) ->> 'accion', 'creado', 'residente: crea');
select is((select array_agg(importe) from egresos where pago_en_linea_id = current_setting('t.r')::bigint),
  array[7.15]::numeric[], 'residente: egreso por la diferencia');

select is(public.ajustar_comision_stripe(current_setting('t.s')::bigint, 22.85) ->> 'accion', 'sin_egreso', 'residente real <= comisión');
select is((select count(*) from egresos where pago_en_linea_id = current_setting('t.s')::bigint), 0::bigint, 'residente real <= comisión: sin egreso');
select is((select comision_stripe from public.pagos_en_linea where id = current_setting('t.s')::bigint), 22.85, 'residente: guarda la real');

-- Idempotencia.
select is(public.ajustar_comision_stripe(current_setting('t.a')::bigint, 99) ->> 'ajustado', 'false', 'segunda llamada (absorbe) no hace nada');
select is(public.ajustar_comision_stripe(current_setting('t.r')::bigint, 99) ->> 'ajustado', 'false', 'segunda llamada (residente) no hace nada');
select is((select array_agg(importe order by pago_en_linea_id) from egresos),
  array[21.37, 7.15]::numeric[], 'egresos sin cambios tras la segunda llamada');

-- Intento no pagado.
select is(public.ajustar_comision_stripe(current_setting('t.n')::bigint, 20) ->> 'ajustado', 'false', 'intento abierto: no hace nada');
select is((select comision_stripe from public.pagos_en_linea where id = current_setting('t.n')::bigint), null, 'intento abierto: sin comisión');

select tests.autenticar_como('tesorero.a@test.local');
select throws_ok(format('select public.ajustar_comision_stripe(%s, 1)', current_setting('t.n')), '42501', null, 'solo service_role');

select * from finish();
rollback;
