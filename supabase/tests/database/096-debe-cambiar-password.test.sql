begin;
select plan(5);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select set_config('t.a1', (select id::text from public.domicilios where fraccionamiento_id = tests.fid('fracc-a') order by id limit 1), false);

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300000961@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300000961@auth.internal'), '3300000961');
update public.residentes set user_id = tests.uid('3300000961@auth.internal')
  where domicilio_id = current_setting('t.a1')::bigint;

select col_not_null('public', 'cuentas_residente', 'debe_cambiar_password', 'debe_cambiar_password es not null');
select col_default_is('public', 'cuentas_residente', 'debe_cambiar_password', 'false', 'por omisión false');
select is(
  (select debe_cambiar_password from public.cuentas_residente where telefono = '3300000961'),
  false, 'cuenta nueva sin marca');

update public.cuentas_residente set debe_cambiar_password = true where telefono = '3300000961';

select is(
  tests.probar('3300000961@auth.internal',
    $q$select debe_cambiar_password::text from public.cuentas_residente where user_id = auth.uid()$q$),
  'true', 'el residente lee su marca');
select is(
  tests.probar('3300000961@auth.internal',
    'update public.cuentas_residente set debe_cambiar_password = false where user_id = auth.uid()'),
  '42501', 'el residente no puede quitarse la marca');

select * from finish();
rollback;
