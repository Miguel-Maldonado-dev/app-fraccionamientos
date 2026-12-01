begin;
select plan(24);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Domicilio de A con pagos (el de crear_datos_negocio) y uno sin pagos.
insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  values (tests.fid('fracc-a'), 'Calle A 2', date '2026-01-01', tests.uid('admin.a@test.local'));
insert into public.residentes (fraccionamiento_id, nombre, telefono, domicilio_id, es_principal)
  select tests.fid('fracc-a'), 'Res A2', '5551111111', id, true from public.domicilios where direccion = 'Calle A 2';

select is(
  tests.probar('admin.a@test.local', 'delete from public.domicilios where id = $1',
    'select id from public.domicilios where direccion = ''Calle A 1'''),
  '23503', 'con pagos: la FK impide borrar (23503)');
select is(
  tests.probar('admin.a@test.local', 'delete from public.domicilios where id = $1',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '1', 'administrador borra un domicilio sin pagos de su fraccionamiento');
select is(
  tests.probar('super@test.local', 'delete from public.domicilios where id = $1',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '1', 'super admin borra un domicilio sin pagos');
select is(
  tests.probar('tesorero.a@test.local', 'delete from public.domicilios where id = $1',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '0', 'tesorero no borra');
select is(
  tests.probar('admin.b@test.local', 'delete from public.domicilios where id = $1',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '0', 'administrador de otro fraccionamiento no borra');

select is(
  tests.probar('super@test.local',
    'select row(r.*)::text from public.resumen_eliminar_domicilio($1) r',
    'select id from public.domicilios where direccion = ''Calle A 1'''),
  '(1,1,1,1,t,t)', 'resumen para el super admin: conteos, PIN y pagos');
select is(
  tests.probar('admin.a@test.local',
    'select row(r.*)::text from public.resumen_eliminar_domicilio($1) r',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '(1,0,0,0,f,f)', 'resumen sin pagos');
select is(
  tests.probar('admin.b@test.local',
    'select count(*) from public.resumen_eliminar_domicilio($1)',
    'select id from public.domicilios where direccion = ''Calle A 1'''),
  '0', 'otro fraccionamiento: sin resumen');
select is(
  tests.probar('tesorero.a@test.local',
    'select count(*) from public.resumen_eliminar_domicilio($1)',
    'select id from public.domicilios where direccion = ''Calle A 1'''),
  '0', 'tesorero: sin resumen');

-- eliminar_domicilio: atómico (encola borrar titular y borra en una transacción).
update public.fraccionamientos set instalacion_id = gen_random_uuid() where id = tests.fid('fracc-a');
update public.domicilios set titular_id = 'aaaaaaaa-0000-0000-0000-000000000001'
  where fraccionamiento_id = tests.fid('fracc-a');

select is(
  tests.probar('tesorero.a@test.local', 'select public.eliminar_domicilio($1)::text',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '42501', 'eliminar_domicilio: tesorero sin permiso');
select is(
  tests.probar('admin.b@test.local', 'select public.eliminar_domicilio($1)::text',
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '42501', 'eliminar_domicilio: administrador de otro fraccionamiento sin permiso');

select is(
  tests.probar('super@test.local', format('select public.eliminar_domicilio($1, %s)::text', tests.fid('fracc-b')),
    'select id from public.domicilios where direccion = ''Calle A 1'''),
  'P0002', 'eliminar_domicilio: con otro fraccionamiento esperado no lo encuentra');
select is(
  tests.probar('super@test.local', format('select public.eliminar_domicilio($1, %s)::text', tests.fid('fracc-a')),
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  'true', 'eliminar_domicilio: devuelve true si encoló borrar titular');
select is(
  tests.probar('admin.b@test.local', 'select public.eliminar_domicilio($1)::text',
    format('insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by) values (%s, %L, current_date, %L) returning id',
      tests.fid('fracc-b'), 'Calle B 9', tests.uid('admin.b@test.local'))),
  'false', 'eliminar_domicilio: sin titular ni instalación devuelve false');

select tests.autenticar_como('admin.a@test.local');
select throws_ok(
  format('select public.eliminar_domicilio(%s)', (select id from public.domicilios where direccion = 'Calle A 1')),
  'P0001', 'Este domicilio tiene pagos registrados y no se puede eliminar.', 'con pagos: P0001');
reset role;
select is((select count(*)::int from public.sincronizaciones_acceso where operacion = 'borrar' and created_at = now()), 0,
  'con pagos: no queda tarea encolada');
select is((select count(*)::int from public.domicilios where direccion = 'Calle A 1'), 1, 'con pagos: el domicilio sigue');

-- Teléfonos del domicilio: uno sincronizado (con telefono_id) y uno aún sin sincronizar.
insert into public.telefonos_acceso (fraccionamiento_id, domicilio_id, telefono, telefono_id)
  select tests.fid('fracc-a'), id, '5552222222', 'bbbbbbbb-0000-0000-0000-000000000001'::uuid
  from public.domicilios where direccion = 'Calle A 2';
insert into public.telefonos_acceso (fraccionamiento_id, domicilio_id, telefono)
  select tests.fid('fracc-a'), id, '5553333333' from public.domicilios where direccion = 'Calle A 2';

-- Un `telefono borrar` sin fila local (entidad_id null) se puede encolar si el domicilio es del fraccionamiento.
select is(
  tests.probar('admin.a@test.local',
    format('insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion, carga) values (%s, $1, ''telefono'', null, ''borrar'', ''{"telefono_id":"x"}'') returning 1', tests.fid('fracc-a')),
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '1', 'telefono borrar sin entidad_id se encola');
select is(
  tests.probar('admin.b@test.local',
    format('insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion, carga) values (%s, $1, ''telefono'', null, ''borrar'', ''{}'') returning id', tests.fid('fracc-b')),
    'select id from public.domicilios where direccion = ''Calle A 2'''),
  '42501', 'telefono sin entidad_id de un domicilio ajeno: rechazado');

select tests.autenticar_como('admin.a@test.local');
select lives_ok(
  format('select public.eliminar_domicilio(%s)', (select id from public.domicilios where direccion = 'Calle A 2')),
  'administrador elimina sin pagos');
reset role;
select is(
  (select carga ->> 'titular_id' from public.sincronizaciones_acceso where entidad = 'domicilio' and operacion = 'borrar' and created_at > now()),
  'aaaaaaaa-0000-0000-0000-000000000001', 'encola borrar con el id del titular, después de los teléfonos');
select is(
  (select array_agg(carga ->> 'telefono_id')::text from public.sincronizaciones_acceso
   where entidad = 'telefono' and operacion = 'borrar' and created_at = now() and entidad_id is not null),
  '{bbbbbbbb-0000-0000-0000-000000000001}', 'encola telefono borrar solo de los números sincronizados');
select is((select count(*)::int from public.telefonos_acceso where telefono in ('5552222222', '5553333333')), 0,
  'los teléfonos se borran en cascada');
select is((select count(*)::int from public.residentes where nombre = 'Res A2'), 0, 'borra en cascada');

select * from finish();
rollback;
