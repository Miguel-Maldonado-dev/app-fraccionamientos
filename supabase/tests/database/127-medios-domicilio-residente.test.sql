begin;
select plan(6);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Cuenta de servicio en A con un residente de la app (3300001271).
insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio,
                               perfil_servicio_id, perfil_servicio_nombre)
  values (tests.fid('fracc-a'), 'Servicio basura', current_date, tests.uid('admin.a@test.local'), true,
          '00000000-0000-0000-0000-0000000000aa', 'Servicio');
select set_config('t.svc', (select id::text from public.domicilios where direccion = 'Servicio basura'), false);
select set_config('t.a1', (select id::text from public.domicilios where direccion = 'Calle A 1'), false);
select set_config('t.b1', (select id::text from public.domicilios where direccion = 'Calle B 1'), false);

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300001271@auth.internal', 'authenticated', 'authenticated'),
  (gen_random_uuid(), '3300001272@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300001271@auth.internal'), '3300001271'),
  (tests.uid('3300001272@auth.internal'), '3300001272');
insert into public.residentes (fraccionamiento_id, nombre, telefono, domicilio_id, es_principal, user_id)
  values (tests.fid('fracc-a'), 'Chofer basura', '3300001271', current_setting('t.svc')::bigint, true,
          tests.uid('3300001271@auth.internal'));
update public.residentes set user_id = tests.uid('3300001272@auth.internal')
  where domicilio_id = current_setting('t.a1')::bigint;

select is(
  tests.probar('3300001271@auth.internal',
    format('select public.medios_domicilio(%s)::text', current_setting('t.svc'))),
  '{tarjeta,telefono}', 'el residente de la cuenta de servicio ve sus medios');

select is(
  tests.probar('3300001272@auth.internal',
    format('select public.medios_domicilio(%s)::text', current_setting('t.a1'))),
  '{tarjeta,telefono}', 'el residente de un domicilio normal ve los medios de su tipo de cuota');

select is(
  tests.probar('3300001272@auth.internal',
    format('select coalesce(public.medios_domicilio(%s)::text, ''null'')', current_setting('t.svc'))),
  'null', 'un residente no ve los medios de otro domicilio');

select is(
  tests.probar('3300001271@auth.internal',
    format('select coalesce(public.medios_domicilio(%s)::text, ''null'')', current_setting('t.b1'))),
  'null', 'un residente no ve los medios de otro fraccionamiento');

select is(
  tests.probar('admin.a@test.local',
    format('select public.medios_domicilio(%s)::text', current_setting('t.svc'))),
  '{tarjeta,telefono}', 'el administrador ve los medios de la cuenta de servicio');

select is(
  tests.probar('admin.a@test.local',
    format('select coalesce(public.medios_domicilio(%s)::text, ''null'')', current_setting('t.b1'))),
  'null', 'un administrador no ve medios de otro fraccionamiento');

select * from finish();
rollback;
