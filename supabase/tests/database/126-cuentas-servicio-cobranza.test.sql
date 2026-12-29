-- Cuentas de servicio, tarea 3: fuera de cobranza e indicadores; acceso forzado igual que
-- un domicilio; lo operativo (residentes, medios, aperturas) sí las incluye.
begin;
select plan(35);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Usuario de cobranza de la plataforma.
insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), 'cobranza126@test.local', 'authenticated', 'authenticated');
insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email, activo) values
  (tests.uid('cobranza126@test.local'), null, 'cobranza', 'Cobranza', 'cobranza126@test.local', true);
insert into public.fraccionamientos_mensualidad (fraccionamiento_id, mensualidad)
  values (tests.fid('fracc-a'), 1000);

-- Indicadores antes de crear la cuenta de servicio.
create function pg_temp.indicadores() returns text language sql as $$
  select concat_ws(' | ',
    tests.probar('admin.a@test.local', 'select row(r.*)::text from public.resumen_domicilios() r'),
    tests.probar('admin.a@test.local', $q$select row(r.*)::text from public.resumen_domicilios(p_estatus => 'Al corriente') r$q$),
    tests.probar('admin.a@test.local', 'select row(r.*)::text from public.resumen_cuotas_periodo(2026, 1) r'),
    tests.probar('admin.a@test.local', 'select row(r.*)::text from public.resumen_pagos() r'),
    tests.probar('admin.a@test.local', 'select row(r.*)::text from public.resumen_financiero_completo r'),
    tests.probar('admin.a@test.local', 'select count(*) || '':'' || coalesce(sum(importe), 0) from public.reporte_pagos_detalle'),
    tests.probar('admin.a@test.local', 'select count(*) || '':'' || coalesce(sum(importe), 0) from public.reporte_pagos_en_linea'),
    tests.probar('cobranza126@test.local', 'select string_agg(row(r.*)::text, '';'' order by r.id) from public.cobranza_resumen() r'))
$$;
create function pg_temp.indicador(n integer) returns text language sql as $$
  select split_part(pg_temp.indicadores(), ' | ', n)
$$;
-- La mensualidad de la plataforma del periodo se genera antes de medir.
select tests.autenticar_como('cobranza126@test.local');
select public.cobranza_generar_cuotas(2026, 3);
reset role;
select set_config('request.jwt.claims', '', true);
create temp table antes as select n, pg_temp.indicador(n) as valor from generate_series(1, 8) n;

-- Tope de domicilios: exactamente lleno con los domicilios normales.
update public.fraccionamientos
  set max_domicilios = (select count(*) from public.domicilios where fraccionamiento_id = tests.fid('fracc-a'))
  where id = tests.fid('fracc-a');

-- La cuenta de servicio no la bloquea el tope.
select lives_ok(
  format($q$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio, perfil_servicio_id, perfil_servicio_nombre)
    values (%s, 'Servicio basura', date '2026-01-01', %L, true, '00000000-0000-0000-0000-0000000000aa', 'Servicio')$q$,
    tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  'el tope no impide crear una cuenta de servicio');
select set_config('t.svc', (select id::text from public.domicilios where direccion = 'Servicio basura'), false);
select set_config('t.norm', (select id::text from public.domicilios where direccion = 'Calle A 1'), false);

-- Un normal sigue topado...
select throws_ok(
  format($q$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by) values (%s, 'Extra 1', current_date, %L)$q$,
    tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  'P0001', null, 'el tope sigue aplicando a domicilios normales');
-- ...y con un lugar libre entra aunque existan cuentas de servicio.
update public.fraccionamientos set max_domicilios = max_domicilios + 1 where id = tests.fid('fracc-a');
select lives_ok(
  format($q$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by) values (%s, 'Extra 2', current_date, %L)$q$,
    tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  'las cuentas de servicio no cuentan para el tope');
delete from public.domicilios where direccion = 'Extra 2';

-- Residente con cuenta de la app, tarjeta y apertura en la cuenta de servicio.
insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300001261@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300001261@auth.internal'), '3300001261');
insert into public.residentes (fraccionamiento_id, nombre, telefono, domicilio_id, es_principal, user_id)
  values (tests.fid('fracc-a'), 'Chofer basura', '3300001261', current_setting('t.svc')::bigint, true,
          tests.uid('3300001261@auth.internal'));
insert into public.tarjetas_acceso (fraccionamiento_id, domicilio_id, numero)
  values (tests.fid('fracc-a'), current_setting('t.svc')::bigint, '9001');
insert into public.aperturas_remotas (fraccionamiento_id, domicilio_id, user_id, resultado)
  values (tests.fid('fracc-a'), current_setting('t.svc')::bigint, tests.uid('3300001261@auth.internal'), 'opened');

-- Generación de cuotas (administración y cron) y de la plataforma.
select tests.autenticar_como('admin.a@test.local');
select lives_ok('select public.generar_cuotas(2026, 3)', 'generar_cuotas corre con cuenta de servicio');
reset role;
select lives_ok($$select private.generar_cuotas_de(tests.fid('fracc-a'), 2026, 4)$$, 'generación del cron corre');
select tests.autenticar_como('cobranza126@test.local');
select is(public.cobranza_generar_cuotas(2026, 3)->>'creadas', '0', 'cobranza_generar_cuotas no crea nada por la cuenta');
reset role;
select is((select count(*)::int from public.cuotas where domicilio_id = current_setting('t.svc')::bigint), 0,
  'ninguna cuota para la cuenta de servicio');
select is((select count(*)::int from public.cuotas where domicilio_id = current_setting('t.norm')::bigint and anio = 2026 and mes in (3, 4)), 2,
  'el domicilio normal sí recibe sus cuotas');
-- La cuota de la plataforma es por fraccionamiento, no por domicilio.
select is((select importe from public.cuotas_plataforma where fraccionamiento_id = tests.fid('fracc-a') and anio = 2026 and mes = 3), 1000::numeric,
  'mensualidad de la plataforma sin cambio');

-- Pago en línea ligado a la cuenta de servicio: bloqueado.
select throws_ok(
  format($q$insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, cuotas, importe, total, cuenta_id, tarifa_pct, tarifa_fijo)
    values (%s, %s, '[{"cuota_id": 1, "importe": 100, "recargo": 0, "descuento": 0}]', 100, 100, 'acct_test', 0.036, 3)$q$, tests.fid('fracc-a'), current_setting('t.svc')),
  'P0001', 'cuenta de servicio sin cobranza', 'sin pagos en línea');

-- Indicadores iguales al valor previo.
select is(pg_temp.indicador(1), (select valor from antes where n = 1), 'resumen_domicilios igual');
select is(pg_temp.indicador(2), (select valor from antes where n = 2), 'resumen_domicilios (Al corriente) igual');
select is(pg_temp.indicador(3), (select valor from antes where n = 3), 'resumen_cuotas_periodo igual');
select is(pg_temp.indicador(4), (select valor from antes where n = 4), 'resumen_pagos igual');
select is(pg_temp.indicador(5), (select valor from antes where n = 5), 'resumen_financiero_completo igual');
select is(pg_temp.indicador(6), (select valor from antes where n = 6), 'reporte_pagos_detalle igual');
select is(pg_temp.indicador(7), (select valor from antes where n = 7), 'reporte_pagos_en_linea igual');
select is(pg_temp.indicador(8), (select valor from antes where n = 8), 'cobranza_resumen igual');
select is(
  tests.probar('admin.a@test.local', 'select string_agg(c.domicilio_id::text, '','') from public.buscar_cuotas_periodo(2026, 3) c'),
  current_setting('t.norm'), 'cuotas del periodo nuevo: solo el domicilio normal');

-- Lo operativo sí incluye la cuenta.
select is(tests.probar('admin.a@test.local', format('select count(*)::text from public.residentes where domicilio_id = %s', current_setting('t.svc'))),
  '1', 'residentes de la cuenta visibles');
select is(tests.probar('admin.a@test.local', format('select count(*)::text from public.aperturas_remotas where domicilio_id = %s', current_setting('t.svc'))),
  '1', 'aperturas de la cuenta visibles');
select is(tests.probar('admin.a@test.local', format('select count(*)::text from public.buscar_domicilios() where id = %s', current_setting('t.svc'))),
  '1', 'la cuenta aparece en la lista de domicilios');

-- Mover filas de cobranza a la cuenta de servicio por update: bloqueado.
insert into public.pagos_en_linea (fraccionamiento_id, domicilio_id, cuotas, importe, total, cuenta_id, tarifa_pct, tarifa_fijo)
  values (tests.fid('fracc-a'), current_setting('t.norm')::bigint, '[{"cuota_id": 1, "importe": 100, "recargo": 0, "descuento": 0}]', 100, 100, 'acct_test', 0.036, 3);
select throws_ok(format('update public.domicilio_concepto set domicilio_id = %s where domicilio_id = %s', current_setting('t.svc'), current_setting('t.norm')),
  'P0001', 'cuenta de servicio sin cobranza', 'update: domicilio_concepto no se mueve a la cuenta');
select throws_ok(format('update public.cuotas set domicilio_id = %s where domicilio_id = %s', current_setting('t.svc'), current_setting('t.norm')),
  'P0001', 'cuenta de servicio sin cobranza', 'update: cuotas no se mueven a la cuenta');
select throws_ok(format('update public.pagos set domicilio_id = %s where domicilio_id = %s', current_setting('t.svc'), current_setting('t.norm')),
  'P0001', 'cuenta de servicio sin cobranza', 'update: pagos no se mueven a la cuenta');
select throws_ok(format('update public.pagos_en_linea set domicilio_id = %s where domicilio_id = %s', current_setting('t.svc'), current_setting('t.norm')),
  'P0001', 'cuenta de servicio sin cobranza', 'update: pagos en línea no se mueven a la cuenta');
select lives_ok(format($q$update public.pagos set importe = importe + 1 where domicilio_id = %s$q$, current_setting('t.norm')),
  'update de otras columnas en filas normales sigue funcionando');

-- Vigilancia: la cuenta llega marcada como servicio.
select tests.autenticar_como('vigilancia.a@test.local');
select is((select string_agg(v.direccion || '=' || v.es_servicio, ',' order by v.direccion) from public.domicilios_vigilancia() v
           where v.direccion in ('Calle A 1', 'Servicio basura')),
  'Calle A 1=false,Servicio basura=true', 'domicilios_vigilancia marca es_servicio');
reset role;
select set_config('request.jwt.claims', '', true);

-- Acceso forzado como en un domicilio normal.
create function pg_temp.estado() returns text language sql as $$
  select e->>'acceso' || '/' || coalesce(e->>'motivo', '-') || '/' || (e->>'moroso')
  from public.estado_app_domicilio(current_setting('t.svc')::bigint) e
$$;
select tests.autenticar_como('3300001261@auth.internal');
select is(pg_temp.estado(), 'activo/-/false', 'sin ajuste: activo');
reset role;

update public.domicilios set acceso_forzado = 'inactivo' where id = current_setting('t.svc')::bigint;
select is(private.moroso_efectivo(current_setting('t.svc')::bigint), true, 'forzado inactivo: moroso_efectivo true');
select is(private.es_moroso(current_setting('t.svc')::bigint), false, 'es_moroso sigue false');
select tests.autenticar_como('3300001261@auth.internal');
select is(pg_temp.estado(), 'inactivo/administracion/true', 'forzado inactivo: bloqueado como un domicilio');
reset role;
select is((select acceso from public.domicilios_info where id = current_setting('t.svc')::bigint), 'Inactivo',
  'domicilios_info: forzado inactivo muestra Inactivo');

update public.domicilios set acceso_forzado = 'activo' where id = current_setting('t.svc')::bigint;
select is(private.moroso_efectivo(current_setting('t.svc')::bigint), false, 'forzado activo: moroso_efectivo false');
select tests.autenticar_como('3300001261@auth.internal');
select is(pg_temp.estado(), 'activo/-/false', 'forzado activo: permitido');
reset role;

select * from finish();
rollback;
