begin;
select plan(72);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Residente con cuenta de la app en el domicilio de A.
insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300001001@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values (tests.uid('3300001001@auth.internal'), '3300001001');
update public.residentes set user_id = tests.uid('3300001001@auth.internal')
  where fraccionamiento_id = tests.fid('fracc-a');

select set_config('t.dom', (select id::text from public.domicilios where direccion = 'Calle A 1'), true);
select set_config('t.c1', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint), true);
-- Dos cuotas más en A: feb y mar.
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, m, make_date(2026, m, 10), 1, c.concepto_id, 500
  from public.cuotas c, (values (2), (3)) as v(m) where c.id = current_setting('t.c1')::bigint;
select set_config('t.c2', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 2), true);
select set_config('t.c3', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 3), true);

insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, cobros_habilitados)
  values (tests.fid('fracc-a'), 'acct_A123', true), (tests.fid('fracc-b'), 'acct_B123', true);

-- Esquema -----------------------------------------------------------------------------------
select is((select count(*)::int from public.metodos_pago where name = 'Tarjeta (en línea)'), 1, 'método Tarjeta (en línea)');
select is((select stripe_pct from public.ajustes_plataforma), 0.036::numeric(6,5), 'pct por omisión');
select is((select stripe_fijo from public.ajustes_plataforma), 3.00::numeric(10,2), 'fijo por omisión');
select has_column('public', 'pagos', 'pago_en_linea_id', 'pagos.pago_en_linea_id');
select is((select count(*)::int from pg_class where oid = any (array['public.stripe_cuentas',
  'public.pagos_en_linea', 'public.ajustes_plataforma']::regclass[]) and relrowsecurity), 3, 'RLS en las 3 tablas');

-- ajustes_plataforma ------------------------------------------------------------------------
select is(tests.probar('3300001001@auth.internal', 'select count(*)::text from public.ajustes_plataforma'), '1', 'residente lee la tarifa');
select is(tests.probar('admin.a@test.local', 'update public.ajustes_plataforma set stripe_pct = 0.05'), '0', 'admin no cambia la tarifa');
select is(tests.probar('super@test.local', 'update public.ajustes_plataforma set stripe_pct = 0.05'), '1', 'super admin cambia la tarifa');

-- stripe_cuentas ----------------------------------------------------------------------------
select is(tests.probar('admin.a@test.local', 'select count(*)::text from public.stripe_cuentas'), '1', 'admin A ve solo la suya');
select is(tests.probar('tesorero.a@test.local', 'select count(*)::text from public.stripe_cuentas'), '0', 'tesorero no ve la tabla');
select is(tests.probar('3300001001@auth.internal', 'select count(*)::text from public.stripe_cuentas'), '0', 'residente no ve la tabla');
select is(tests.probar('super@test.local', 'select count(*)::text from public.stripe_cuentas'), (select count(*)::text from public.stripe_cuentas), 'super admin ve todas');
select is(tests.probar('admin.a@test.local', 'update public.stripe_cuentas set comision_a_cargo = ''residente'''), '1',
  'admin cambia comision_a_cargo');
select is(tests.probar('admin.a@test.local', 'update public.stripe_cuentas set cuenta_id = ''acct_X'''), '42501',
  'admin no cambia cuenta_id');
select is(tests.probar('admin.a@test.local', 'update public.stripe_cuentas set cobros_habilitados = false'), '42501',
  'admin no cambia cobros_habilitados');
select is(tests.probar('admin.a@test.local', 'delete from public.stripe_cuentas'), '0', 'admin no desconecta');
select is(tests.probar('admin.b@test.local', $$update public.stripe_cuentas set comision_a_cargo = 'residente' where cuenta_id = 'acct_A123'$$),
  '0', 'admin B no toca la de A');
select is(tests.probar('super@test.local', 'update public.stripe_cuentas set cuenta_id = ''acct_Z'' where cuenta_id = ''acct_A123'''), '1',
  'super admin cambia cuenta_id');

-- Revisión final I3: soporte solo lee stripe_cuentas.
insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'soporte@test.local', 'authenticated', 'authenticated');
insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email, activo)
  values (tests.uid('soporte@test.local'), null, 'soporte', 'Soporte', 'soporte@test.local', true);
select is(tests.probar('soporte@test.local', 'select count(*)::text from public.stripe_cuentas'), (select count(*)::text from public.stripe_cuentas), 'soporte ve todas');
select is(tests.probar('soporte@test.local', 'update public.stripe_cuentas set cobros_habilitados = false'), '0',
  'soporte no cambia cobros_habilitados');
select is(tests.probar('soporte@test.local', $$update public.stripe_cuentas set comision_a_cargo = 'residente'$$), '0',
  'soporte no cambia la comisión');
select is(tests.probar('soporte@test.local', 'delete from public.stripe_cuentas'), '0', 'soporte no desconecta');
select is(tests.probar('soporte@test.local',
  $$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id) select id, 'acct_S1' from public.fraccionamientos limit 1$$),
  '42501', 'soporte no conecta');

-- pagos_en_linea: intentos ------------------------------------------------------------------
-- I1: c1 (importe 475) y c2 (500); comisión del fraccionamiento.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c1')::bigint, 'importe', 475, 'recargo', 25, 'descuento', 50),
                      jsonb_build_object('cuota_id', current_setting('t.c2')::bigint, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    975, 0, 975, 'acct_A123', 'cs_1', 0.036, 3.00);
select set_config('t.i1', (select id::text from public.pagos_en_linea where sesion_id = 'cs_1'), true);

select is(tests.probar('3300001001@auth.internal', 'select count(*)::text from public.pagos_en_linea'), '1', 'residente lee su intento');
select is(tests.probar('tesorero.a@test.local', 'select count(*)::text from public.pagos_en_linea'), '1', 'gestión A lee el intento');
select is(tests.probar('admin.b@test.local', 'select count(*)::text from public.pagos_en_linea'), '0', 'gestión B no lo ve');
select is(tests.probar('admin.a@test.local', 'update public.pagos_en_linea set estado = ''pagado'''), '42501', 'authenticated no escribe');
select is(tests.probar('admin.a@test.local',
  format('select public.registrar_pago_en_linea(%s, ''pi_x'')::text', current_setting('t.i1'))), '42501',
  'authenticated no ejecuta la RPC');

-- Registro con service_role.
set local role service_role;
select is(public.registrar_pago_en_linea(current_setting('t.i1')::bigint, 'pi_1') ->> 'estado', 'pagado', 'I1 pagado');
reset role;
select is((select count(*)::int from public.pagos where pago_en_linea_id = current_setting('t.i1')::bigint), 2, 'dos pagos');
select is((select array_agg(importe order by cuota_id) from public.pagos where pago_en_linea_id = current_setting('t.i1')::bigint),
  array[475, 500]::numeric[], 'importes congelados');
select is((select count(*)::int from public.cuotas where id in (current_setting('t.c1')::bigint, current_setting('t.c2')::bigint) and estatus_id = 2),
  2, 'cuotas marcadas Pagado');
select is((select recibo #>> '{stripe,payment_intent}' from public.pagos where cuota_id = current_setting('t.c1')::bigint), 'pi_1',
  'recibo con payment_intent');
select is((select ((recibo ->> 'subtotal')::numeric)::int || '/' || (recibo ->> 'recargo') || '/' || (recibo ->> 'descuento') || '/' || (recibo ->> 'residente')
  from public.pagos where cuota_id = current_setting('t.c1')::bigint), '500/25/50/Residente A', 'forma del recibo');
-- Egreso: 975×0.036×1.16 + 3×1.16 = 44.20
select is((select importe from public.movimientos_financieros where tipo_id = 2 and descripcion like 'Comisión por pago en línea%'
  and fraccionamiento_id = tests.fid('fracc-a')), 44.20::numeric, 'egreso de comisión');
select is((select descripcion from public.movimientos_financieros where tipo_id = 2 and descripcion like 'Comisión por pago en línea%'
  and fraccionamiento_id = tests.fid('fracc-a')),
  'Comisión por pago en línea · Pago referencia: ' || (select string_agg(referencia::text, ', ' order by id) from public.pagos
    where pago_en_linea_id = (select pago_en_linea_id from public.pagos where cuota_id = current_setting('t.c1')::bigint)),
  'egreso con la referencia de los pagos');

-- Idempotencia.
select is(public.registrar_pago_en_linea(current_setting('t.i1')::bigint, 'pi_1') -> 'pagos',
  (select jsonb_agg(jsonb_build_object('pago_id', id, 'cuota_id', cuota_id) order by id) from public.pagos
   where pago_en_linea_id = current_setting('t.i1')::bigint), 'reintento devuelve los mismos pagos');
select is((select count(*)::int from public.pagos where pago_en_linea_id = current_setting('t.i1')::bigint)
  + (select count(*)::int from public.movimientos_financieros where descripcion like 'Comisión por pago en línea%' and fraccionamiento_id = tests.fid('fracc-a')), 3,
  'sin duplicados tras reintento');

-- I2: c3 a cargo del residente (comisión > 0): sin egreso.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c3')::bigint, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, 22.85, 522.85, 'acct_A123', 'cs_2', 0.036, 3.00);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_2'), 'pi_2') ->> 'estado',
  'pagado', 'I2 pagado');
select is((select count(*)::int from public.movimientos_financieros where descripcion like 'Comisión por pago en línea%' and fraccionamiento_id = tests.fid('fracc-a')), 1,
  'sin egreso cuando paga el residente');

-- I3: c1 ya pagada (por I1, otro medio para I3) → revisar sin insertar.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c1')::bigint, 'importe', 475, 'recargo', 25, 'descuento', 50)),
    475, 0, 475, 'acct_A123', 'cs_3', 0.036, 3.00);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_3'), 'pi_3') ->> 'estado',
  'revisar', 'pagada por otro medio → revisar');
select is((select count(*)::int from public.pagos where cuota_id = current_setting('t.c1')::bigint)
  + (select count(*)::int from public.movimientos_financieros where descripcion like 'Comisión por pago en línea%' and fraccionamiento_id = tests.fid('fracc-a')), 2,
  'revisar no inserta pagos ni egreso');


-- I4: intento 'expirado' que recibe checkout.session.completed: se registra igual (Stripe ya cobró).
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, 4, date '2026-04-10', 1, concepto_id, 500
  from public.cuotas where id = current_setting('t.c1')::bigint;
select set_config('t.c4', (select id::text from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 4), true);
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo, estado)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c4')::bigint, 'importe', 500, 'recargo', 7, 'descuento', 0)),
    500, 10, 510, 'acct_A123', 'cs_4', 0.036, 3.00, 'expirado');
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_4'), 'pi_4') ->> 'estado',
  'pagado', 'intento expirado que recibe completed se registra');
select is((select (recibo ->> 'recargo') || '/' || ((recibo ->> 'subtotal')::numeric)::int from public.pagos where cuota_id = current_setting('t.c4')::bigint),
  '7/493', 'recibo usa recargo congelado, no el actual');

-- I5: suma de cuotas distinta del importe -> revisar, sin excepción.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c4')::bigint + 1000, 'importe', 100, 'recargo', 0, 'descuento', 0)),
    200, 0, 200, 'acct_A123', 'cs_5', 0.036, 3.00);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_5'), 'pi_5') ->> 'estado',
  'revisar', 'suma distinta -> revisar');
select ok((select detalle like '%suma%' from public.pagos_en_linea where sesion_id = 'cs_5'), 'detalle explica la suma');

-- Revisión final I1: tolerancia de medio centavo (105.125 en el jsonb, 105.13 en el intento).
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', current_setting('t.c4')::bigint + 2000, 'importe', 105.125, 'recargo', 0, 'descuento', 0)),
    105.13, 0, 105.13, 'acct_A123', 'cs_6', 0.036, 3.00);
select registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_6'), 'pi_6');
select ok((select detalle not like '%suma%' from public.pagos_en_linea where sesion_id = 'cs_6'), 'medio centavo de diferencia no marca la suma');

-- Forma de cuotas: falta recargo -> check.
select throws_ok($$insert into public.pagos_en_linea (fraccionamiento_id, user_id, cuotas, importe, total, cuenta_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), tests.uid('3300001001@auth.internal'), '[{"cuota_id":1,"importe":10}]', 10, 10, 'acct_A123', 0.036, 3)$$,
  '23514', null, 'cuotas sin recargo/descuento -> 23514');

-- Ronda 3: un solo intento abierto por cuota (P0010 'intento_abierto').
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, m, make_date(2026, m, 10), 1, concepto_id, 500
  from public.cuotas, (values (5), (6)) v(m) where id = current_setting('t.c1')::bigint;
create temp table t_ab on commit drop as
  select (select id from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 5) c5,
         (select id from public.cuotas where domicilio_id = current_setting('t.dom')::bigint and mes = 6) c6;
create function pg_temp.intento(p_cuota bigint, p_sesion text) returns void language sql as $f$
  insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', p_cuota, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, 500, 'acct_A123', p_sesion, 0.036, 3.00);
$f$;
select lives_ok($$select pg_temp.intento((select c5 from t_ab), 'cs_r3a')$$, 'primer intento abierto');
select throws_ok($$select pg_temp.intento((select c5 from t_ab), 'cs_r3b')$$, 'P0010', 'intento_abierto',
  'segundo intento abierto con cuota compartida falla');
select lives_ok($$select pg_temp.intento((select c6 from t_ab), 'cs_r3c')$$, 'otro intento con cuotas distintas pasa');
update public.pagos_en_linea set estado = 'expirado' where sesion_id = 'cs_r3a';
select lives_ok($$select pg_temp.intento((select c5 from t_ab), 'cs_r3d')$$, 'con el anterior expirado pasa');

-- Comisión real de Stripe (p_comision_stripe) ---------------------------------------------
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, 2026, m, make_date(2026, m, 10), 1, concepto_id, 500
  from public.cuotas, (values (7), (8), (9), (10), (11)) v(m) where id = current_setting('t.c1')::bigint;
create function pg_temp.intento_cs(p_mes int, p_sesion text, p_comision numeric) returns bigint language sql as $f$
  insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, user_id, cuotas, importe, comision, total, cuenta_id, sesion_id, tarifa_pct, tarifa_fijo)
  select tests.fid('fracc-a'), current_setting('t.dom')::bigint, tests.uid('3300001001@auth.internal'),
    jsonb_build_array(jsonb_build_object('cuota_id', c.id, 'importe', 500, 'recargo', 0, 'descuento', 0)),
    500, p_comision, 500 + p_comision, 'acct_A123', p_sesion, 0.036, 3.00
  from public.cuotas c where c.domicilio_id = current_setting('t.dom')::bigint and c.mes = p_mes
  returning id;
$f$;
-- Egresos de comisión del intento (por la referencia de sus pagos en la descripción).
create function pg_temp.egresos(p_sesion text) returns table (n int, total numeric) language sql as $f$
  select count(*)::int, sum(m.importe) from public.movimientos_financieros m
  where m.tipo_id = 2 and m.fraccionamiento_id = tests.fid('fracc-a')
    and m.descripcion = 'Comisión por pago en línea · Pago referencia: ' ||
      (select string_agg(p.referencia::text, ', ' order by p.id) from public.pagos p
       where p.pago_en_linea_id = (select id from public.pagos_en_linea where sesion_id = p_sesion));
$f$;
select has_function('public', 'registrar_pago_en_linea', array['bigint', 'text', 'numeric'], 'RPC con p_comision_stripe');
select hasnt_function('public', 'registrar_pago_en_linea', array['bigint', 'text'], 'sin la sobrecarga vieja');

-- Absorbe con comisión real → egreso = real.
select pg_temp.intento_cs(7, 'cs_r1', 0);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_r1'), 'pi_r1', 25.55) ->> 'estado',
  'pagado', 'absorbe con real: pagado');
select is((select n || '/' || total from pg_temp.egresos('cs_r1')), '1/25.55', 'absorbe con real: egreso = comisión real');
select is((select comision_stripe from public.pagos_en_linea where sesion_id = 'cs_r1'), 25.55::numeric, 'comision_stripe guardada');
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_r1'), 'pi_r1', 99) ->> 'estado',
  'pagado', 'reintento con otra comisión');
select is((select n || '/' || total from pg_temp.egresos('cs_r1')), '1/25.55', 'reintento no duplica ni cambia el egreso');
select is((select comision_stripe from public.pagos_en_linea where sesion_id = 'cs_r1'), 25.55::numeric, 'reintento no cambia comision_stripe');

-- Absorbe sin comisión real → estimación: 500×0.036×1.16 + 3×1.16 = 24.36.
select pg_temp.intento_cs(8, 'cs_r2', 0);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_r2'), 'pi_r2') ->> 'estado',
  'pagado', 'absorbe sin real: pagado');
select is((select n || '/' || total from pg_temp.egresos('cs_r2')), '1/24.36', 'absorbe sin real: egreso estimado');
select is((select comision_stripe from public.pagos_en_linea where sesion_id = 'cs_r2'), null::numeric, 'sin real: comision_stripe null');

-- Residente con real mayor → egreso por la diferencia.
select pg_temp.intento_cs(9, 'cs_r3', 22.85);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_r3'), 'pi_r3', 30.00) ->> 'estado',
  'pagado', 'residente real mayor: pagado');
select is((select n || '/' || total from pg_temp.egresos('cs_r3')), '1/7.15', 'residente real mayor: egreso por la diferencia');

-- Residente con real igual o menor → sin egreso.
select pg_temp.intento_cs(10, 'cs_r4', 22.85);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_r4'), 'pi_r4', 22.85) ->> 'estado',
  'pagado', 'residente real igual: pagado');
select is((select n from pg_temp.egresos('cs_r4')), 0, 'residente real igual: sin egreso');
select pg_temp.intento_cs(11, 'cs_r5', 22.85);
select is(public.registrar_pago_en_linea((select id from public.pagos_en_linea where sesion_id = 'cs_r5'), 'pi_r5', 20.00) ->> 'estado',
  'pagado', 'residente real menor: pagado');
select is((select n from pg_temp.egresos('cs_r5')), 0, 'residente real menor: sin egreso');

-- Ronda 1: borrar la cuenta auth del residente conserva pagos con user_id nulo.
delete from auth.users where id = tests.uid('3300001001@auth.internal');
select is((select count(*)::int from public.pagos where pago_en_linea_id is not null and user_id is null and fraccionamiento_id = tests.fid('fracc-a')), 9, 'pagos conservados con user_id null');
select is((select count(*)::int from public.movimientos_financieros where descripcion like 'Comisión por pago en línea%' and user_id is null and fraccionamiento_id = tests.fid('fracc-a')), 4, 'egreso conservado con user_id null');
select is((select nombre_usuario from public.reporte_pagos_detalle where user_id is null and metodo_pago_id = (select id from public.metodos_pago where name = 'Tarjeta (en línea)') limit 1), 'Usuario eliminado', 'reporte muestra Usuario eliminado');

select * from finish();
rollback;
