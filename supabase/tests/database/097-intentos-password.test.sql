begin;
select plan(5);

select tests.crear_escenario();

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300000971@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300000971@auth.internal'), '3300000971');
insert into public.intentos_password (user_id) values (tests.uid('3300000971@auth.internal'));

select has_table('public', 'intentos_password', 'existe intentos_password');
select ok((select relrowsecurity from pg_class where oid = 'public.intentos_password'::regclass), 'RLS activa');
select is(
  tests.probar('3300000971@auth.internal', 'select count(*)::text from public.intentos_password'),
  '42501', 'el residente no puede leer intentos');
select is(
  tests.probar('3300000971@auth.internal',
    'insert into public.intentos_password (user_id) values (auth.uid())'),
  '42501', 'el residente no puede insertar intentos');
delete from auth.users where email = '3300000971@auth.internal';
select is((select count(*)::int from public.intentos_password), 0, 'se borran en cascada con el usuario');

select * from finish();
rollback;
