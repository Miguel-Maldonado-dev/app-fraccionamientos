begin;
select plan(26);

select tests.crear_escenario();
select tests.crear_datos_negocio();

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300002001@auth.internal', 'authenticated', 'authenticated'),
  (gen_random_uuid(), '3300002002@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300002001@auth.internal'), '3300002001'), (tests.uid('3300002002@auth.internal'), '3300002002');
update public.residentes set user_id = tests.uid('3300002001@auth.internal')
  where fraccionamiento_id = tests.fid('fracc-a');

select set_config('t.dom', (select id::text from public.domicilios where direccion = 'Calle A 1'), true);
select set_config('t.c1', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint), true);
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, m, make_date(2026, m, 10), 1, c.concepto_id, 500
  from public.cuotas c, (values (7), (8)) as v(m) where c.id = current_setting('t.c1')::bigint;
select set_config('t.c2', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 7), true);
select set_config('t.c3', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 8), true);
update public.cuotas set importe = 500 where id = current_setting('t.c1')::bigint;

-- I1: 3 cuotas, comisión absorbida por el fraccionamiento.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300002001@auth.internal'),
    (select jsonb_agg(jsonb_build_object('cuota_id', c.id, 'importe', 500, 'recargo', 0, 'descuento', 0) order by c.id)
       from public.cuotas c where c.id in (current_setting('t.c1')::bigint, current_setting('t.c2')::bigint, current_setting('t.c3')::bigint)),
    1500, 0, 1500, 'acct_A1', 'cs_r1', 0.036, 3.00;
select set_config('t.i1', (select id::text from public.pagos_en_linea where sesion_id = 'cs_r1'), true);
select is(public.registrar_pago_en_linea(current_setting('t.i1')::bigint, 'pi_r1') ->> 'estado', 'pagado', 'I1 pagado');

-- I2: 'revisar' de otro usuario (sin residente en el domicilio) con comisión a cargo del residente.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id,
    tarifa_pct, tarifa_fijo, estado, payment_intent_id, detalle, created_at)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300002002@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c1')::bigint, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, 22.85, 522.85, 'acct_A1', 'cs_r2', 0.036, 3.00, 'revisar', 'pi_r2', 'Cuota ya pagada',
    timestamptz '2026-03-01 03:00:00+00');

-- I3: cuota de septiembre pagada con la comisión a cargo del residente.
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, 9, date '2026-09-10', 1, concepto_id, 500
  from public.cuotas where id = current_setting('t.c1')::bigint;
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300002001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', c.id, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, 22.85, 522.85, 'acct_A1', 'cs_r3', 0.036, 3.00
  from public.cuotas c where c.domicilio_id = current_setting('t.dom')::bigint and c.mes = 9;
select set_config('t.i3', (select id::text from public.pagos_en_linea where sesion_id = 'cs_r3'), true);
select is(public.registrar_pago_en_linea(current_setting('t.i3')::bigint, 'pi_r3') ->> 'estado', 'pagado', 'I3 pagado');

-- I4 (absorbe) e I5 (residente) con comisión real de Stripe.
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, m, make_date(2026, m, 10), 1, concepto_id, 500
  from public.cuotas, (values (10), (11)) v(m) where id = current_setting('t.c1')::bigint;
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300002001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', c.id, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, v.com, 500 + v.com, 'acct_A1', v.ses, 0.036, 3.00
  from public.cuotas c join (values (10, 0::numeric, 'cs_r4'), (11, 22.85, 'cs_r5')) v(mes, com, ses) on v.mes = c.mes
  where c.domicilio_id = current_setting('t.dom')::bigint;
select set_config('t.i4', (select id::text from public.pagos_en_linea where sesion_id = 'cs_r4'), true);
select set_config('t.i5', (select id::text from public.pagos_en_linea where sesion_id = 'cs_r5'), true);
select is(public.registrar_pago_en_linea(current_setting('t.i4')::bigint, 'pi_r4', 27.10) ->> 'estado', 'pagado', 'I4 pagado');
select is(public.registrar_pago_en_linea(current_setting('t.i5')::bigint, 'pi_r5', 30.00) ->> 'estado', 'pagado', 'I5 pagado');

-- Se lee como la gestión de A (la vista solo devuelve filas a la gestión del fraccionamiento).
select tests.autenticar_como('tesorero.a@test.local');
create temp table r as select * from public.reporte_pagos_en_linea
  where fraccionamiento_id in (tests.fid('fracc-a'), tests.fid('fracc-b'));
reset role;

select is((select count(*)::int from r where intento_id = current_setting('t.i1')::bigint), 3, '3 cuotas → 3 filas');
select is((select count(comision)::int from r where intento_id = current_setting('t.i1')::bigint), 1, 'una sola comisión');
-- 1500×0.036×1.16 + 3×1.16 = 66.12
select is((select sum(comision) from r where intento_id = current_setting('t.i1')::bigint), 66.12::numeric, 'comisión estimada');
select is((select min(residente) from r where intento_id = current_setting('t.i1')::bigint), 'Residente A', 'nombre del residente');
select is((select min(payment_intent_id) from r where intento_id = current_setting('t.i1')::bigint), 'pi_r1', 'referencia de Stripe');
select is((select count(*)::int from r where estado = 'revisar'), 1, 'revisar aparece una vez');
select is((select residente || '|' || importe || '|' || comision || '|' || comision_a_cargo || '|' || fecha_pago from r where estado = 'revisar'),
  'Residente eliminado|500.00|22.85|residente|2026-02-28', 'fila revisar: sin residente, fecha en hora de México');

select is((select comision || '|' || comision_a_cargo || '|' || estado from r where intento_id = current_setting('t.i3')::bigint),
  '22.85|residente|pagado', 'comisión a cargo del residente en un pago registrado');

select is((select comision || '|' || comision_absorbida from r where intento_id = current_setting('t.i4')::bigint),
  '27.10|27.10', 'absorbe: comisión real en lugar de la estimada');
select is((select comision || '|' || comision_a_cargo || '|' || comision_absorbida from r where intento_id = current_setting('t.i5')::bigint),
  '30.00|residente|7.15', 'residente: comisión real y lo absorbido por la diferencia');
select is((select comision_absorbida from r where intento_id = current_setting('t.i1')::bigint and comision is not null), 66.12::numeric,
  'absorbe sin real: absorbida = estimada');
select is((select comision_absorbida from r where intento_id = current_setting('t.i3')::bigint), 0::numeric,
  'residente sin real: nada absorbido');
select is((select comision_absorbida from r where estado = 'revisar'), null::numeric, 'revisar: sin absorbida');
select is((select sum(comision_absorbida) from r where fraccionamiento_id = tests.fid('fracc-a') and estado = 'pagado'),
  (select sum(importe) from public.movimientos_financieros where tipo_id = 2 and fraccionamiento_id = tests.fid('fracc-a')
     and descripcion like 'Comisión por pago en línea%'),
  'total absorbido cuadra con los egresos de comisión');

-- RLS por fraccionamiento y rol.
select is(tests.probar('3300002001@auth.internal', format(
  'select count(*)::text from public.reporte_pagos_en_linea where intento_id in (%s, %s)',
  current_setting('t.i1'), (select id from public.pagos_en_linea where sesion_id = 'cs_r2'))), '0', 'residente del domicilio no ve el reporte');
select is(tests.probar('3300002001@auth.internal', 'select count(*)::text from public.pagos_en_linea'), '5',
  'el residente sí lee sus intentos en la tabla');
-- Bordes del rango inclusivos (como la consulta TS: gte/lte sobre fecha_pago).
select is(tests.probar('tesorero.a@test.local', format(
  $q$select count(*)::text from public.reporte_pagos_en_linea where intento_id = %s and fecha_pago >= '2026-02-28' and fecha_pago <= '2026-02-28'$q$,
  (select id from public.pagos_en_linea where sesion_id = 'cs_r2'))), '1', 'inicio = fin = fecha incluye la fila');
select is(tests.probar('tesorero.a@test.local', format(
  $q$select count(*)::text from public.reporte_pagos_en_linea where intento_id = %s and fecha_pago >= '2026-03-01'$q$,
  (select id from public.pagos_en_linea where sesion_id = 'cs_r2'))), '0', 'fecha UTC del día siguiente no cuenta');
select is(tests.probar('tesorero.a@test.local', format(
  'select count(*)::text from public.reporte_pagos_en_linea where intento_id in (%s, %s)',
  current_setting('t.i1'), (select id from public.pagos_en_linea where sesion_id = 'cs_r2'))), '4', 'gestión A ve sus filas');
select is(tests.probar('admin.b@test.local', format(
  'select count(*)::text from public.reporte_pagos_en_linea where intento_id in (%s, %s)',
  current_setting('t.i1'), (select id from public.pagos_en_linea where sesion_id = 'cs_r2'))), '0', 'gestión B no las ve');

-- Residente borrado: user_id nulo.
update public.pagos_en_linea set user_id = null where id = current_setting('t.i1')::bigint;
select is(tests.probar('tesorero.a@test.local', format(
  'select min(residente) from public.reporte_pagos_en_linea where intento_id = %s', current_setting('t.i1'))),
  'Residente eliminado', 'user_id nulo → Residente eliminado');
select ok((select bool_and(c.reloptions @> array['security_invoker=on']) from pg_class c where c.oid = 'public.reporte_pagos_en_linea'::regclass),
  'vista security_invoker');

select * from finish();
rollback;
