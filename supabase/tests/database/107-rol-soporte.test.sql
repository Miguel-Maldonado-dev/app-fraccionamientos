begin;
select plan(11);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Usuario de soporte (consola, sin fraccionamiento).
insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'soporte@test.local', 'authenticated', 'authenticated');
insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email, activo)
  values (tests.uid('soporte@test.local'), null, 'soporte', 'Soporte', 'soporte@test.local', true);
insert into auth.users (id, email, aud, role) values (gen_random_uuid(), 'nuevo@test.local', 'authenticated', 'authenticated');

select throws_ok(
  $$insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email)
    values (gen_random_uuid(), 1, 'soporte', 'X', 'x@test.local')$$,
  '23514', null, 'soporte con fraccionamiento -> 23514');

-- Mismos privilegios que el super admin en los datos.
select is(
  tests.probar('soporte@test.local', 'update public.domicilios set observaciones = ''x'' where fraccionamiento_id = $1',
    $$select tests.fid('fracc-a')$$) <> '0', true, 'soporte edita domicilios de cualquier fraccionamiento');
select is(
  tests.probar('soporte@test.local', 'update public.fraccionamientos set nombre = nombre where id = $1',
    $$select tests.fid('fracc-b')$$), '1', 'soporte edita fraccionamientos');
select is(
  tests.probar('soporte@test.local',
    format('update public.perfiles set nombre = ''Admin A'' where id = %L', tests.uid('admin.a@test.local'))), '1', 'soporte administra usuarios de fraccionamiento');

-- Pero no a los usuarios de la consola.
select is(
  tests.probar('soporte@test.local',
    format('insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email) values (%L, null, ''soporte'', ''N'', ''nuevo@test.local'')', tests.uid('nuevo@test.local'))), '42501', 'soporte no crea perfiles (solo el servidor con service role)');
select is(
  tests.probar('soporte@test.local',
    format('update public.perfiles set activo = false where id = %L', tests.uid('super@test.local'))), '0', 'soporte no desactiva al super admin');
select is(
  tests.probar('soporte@test.local',
    format('update public.perfiles set rol = ''super_admin'' where id = %L', tests.uid('soporte@test.local'))), '0', 'soporte no se sube a super admin');

-- El super admin sí, salvo desactivarse a sí mismo.
select is(
  tests.probar('super@test.local',
    format('update public.perfiles set nombre = ''Soporte 2'' where id = %L', tests.uid('soporte@test.local'))),
  '1', 'super admin edita usuarios de soporte');
select is(
  tests.probar('super@test.local',
    format('update public.perfiles set activo = false where id = %L', tests.uid('soporte@test.local'))), '1', 'super admin desactiva a soporte');
select is(
  tests.probar('super@test.local',
    format('update public.perfiles set activo = false where id = %L', tests.uid('super@test.local'))), '42501', 'super admin no se desactiva a sí mismo');

-- Soporte inactivo pierde acceso.
update public.perfiles set activo = false where id = tests.uid('soporte@test.local');
select is(
  tests.probar('soporte@test.local', 'update public.fraccionamientos set nombre = nombre where id = $1',
    $$select tests.fid('fracc-b')$$), '0', 'soporte inactivo no tiene privilegios');

select * from finish();
rollback;
