begin;
select plan(7);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select set_config('t.a1', (select id::text from public.domicilios where fraccionamiento_id = tests.fid('fracc-a')), false);

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300001021@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300001021@auth.internal'), '3300001021');
update public.residentes set user_id = tests.uid('3300001021@auth.internal'), es_principal = true
  where id = (select min(id) from public.residentes where domicilio_id = current_setting('t.a1')::bigint);
delete from public.pines_acceso where domicilio_id = current_setting('t.a1')::bigint;

create function pg_temp.estado() returns text language sql as $f$
  select tests.probar('3300001021@auth.internal', format(
    $q$select (e->>'puede_generar_pin') || '|' || (e->>'pin_disponible') from public.estado_app_domicilio(%s) e$q$,
    current_setting('t.a1')))
$f$;

select is(pg_temp.estado(), 'false|false', 'sin titular ni instalación: no disponible');

update public.fraccionamientos set instalacion_id = gen_random_uuid() where id = tests.fid('fracc-a');
update public.domicilios set titular_id = gen_random_uuid() where id = current_setting('t.a1')::bigint;
select is(pg_temp.estado(), 'false|true', 'sin medio pin: disponible pero no puede generar');

insert into public.fraccionamiento_medios (fraccionamiento_id, medio) values (tests.fid('fracc-a'), 'pin')
  on conflict do nothing;
update public.concepto_pago_acceso set medios = '{tarjeta,telefono,pin}' where fraccionamiento_id = tests.fid('fracc-a');
select is(pg_temp.estado(), 'true|true', 'principal, sin PIN, con medio y sincronizado: puede generar');

insert into public.residentes (nombre, domicilio_id, fraccionamiento_id, es_principal)
  values ('Otro principal', current_setting('t.a1')::bigint, tests.fid('fracc-a'), true);
select is(pg_temp.estado(), 'false|true', 'no principal: no puede generar');

update public.residentes set es_principal = true where user_id = tests.uid('3300001021@auth.internal');
insert into public.pines_acceso (domicilio_id, fraccionamiento_id, pin)
  values (current_setting('t.a1')::bigint, tests.fid('fracc-a'), '4321');
select is(pg_temp.estado(), 'false|true', 'con PIN: no puede generar');

select is(
  tests.probar('3300001021@auth.internal', 'select count(*)::text from public.pin_generaciones'),
  '42501', 'residente no lee pin_generaciones');
select ok(
  (select relrowsecurity from pg_class where oid = 'public.pin_generaciones'::regclass), 'pin_generaciones con RLS');

select * from finish();
rollback;
