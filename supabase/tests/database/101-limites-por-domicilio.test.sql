begin;
select plan(19);

select tests.crear_escenario();
select tests.crear_datos_negocio();

with d as (
  insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  values (tests.fid('fracc-a'), 'Calle Tope 1', date '2026-01-01', tests.uid('admin.a@test.local')) returning id
)
select set_config('t.d', (select id::text from d), false);

-- Defaults y permisos -------------------------------------------------------------------

select is(
  (select row(max_residentes, max_tarjetas, max_controles)::text from public.fraccionamientos
   where id = tests.fid('fracc-a')),
  '(5,5,2)', 'defaults: 5 residentes, 5 tarjetas, 2 controles');
select is(
  tests.probar('admin.a@test.local', 'update public.fraccionamientos set max_residentes = 10') || '/' ||
  tests.probar('admin.a@test.local', 'update public.fraccionamientos set max_tarjetas = 10') || '/' ||
  tests.probar('admin.a@test.local', 'update public.fraccionamientos set max_controles = 10'),
  '42501/42501/42501', 'administrador no cambia los topes');
select is(
  tests.probar('super@test.local', 'update public.fraccionamientos set max_tarjetas = 7 where id = $1',
    $$select tests.fid('fracc-a')$$),
  '1', 'super admin cambia los topes');
select is(
  tests.probar('super@test.local', 'update public.fraccionamientos set max_controles = 51 where id = $1',
    $$select tests.fid('fracc-a')$$) || '/' ||
  tests.probar('super@test.local', 'update public.fraccionamientos set max_residentes = 0 where id = $1',
    $$select tests.fid('fracc-a')$$),
  '23514/23514', 'topes fuera de 1..50 -> 23514');
select is(
  tests.probar('admin.a@test.local', 'update public.fraccionamientos set max_residentes_app = 6'),
  '23514', 'administrador no sube max_residentes_app arriba de max_residentes');

-- Ajuste de max_residentes_app ------------------------------------------------------------

update public.fraccionamientos set max_residentes = 10, max_residentes_app = 8 where id = tests.fid('fracc-a');
update public.fraccionamientos set max_residentes = 3 where id = tests.fid('fracc-a');
select is(
  (select row(max_residentes, max_residentes_app)::text from public.fraccionamientos where id = tests.fid('fracc-a')),
  '(3,3)', 'bajar max_residentes ajusta max_residentes_app');
update public.fraccionamientos set max_residentes = 6 where id = tests.fid('fracc-a');
select is(
  (select max_residentes_app from public.fraccionamientos where id = tests.fid('fracc-a'))::int,
  3, 'subir max_residentes no cambia max_residentes_app');

-- Topes por domicilio ---------------------------------------------------------------------

update public.fraccionamientos set max_residentes = 2, max_tarjetas = 1, max_controles = 1
  where id = tests.fid('fracc-a');

select lives_ok(
  format($$insert into public.residentes (fraccionamiento_id, nombre, domicilio_id)
    values (%s, 'R1', %s), (%s, 'R2', %s)$$,
    tests.fid('fracc-a'), current_setting('t.d'), tests.fid('fracc-a'), current_setting('t.d')),
  'residentes hasta el tope');
select throws_ok(
  format($$insert into public.residentes (fraccionamiento_id, nombre, domicilio_id) values (%s, 'R3', %s)$$,
    tests.fid('fracc-a'), current_setting('t.d')),
  'P0001', 'Este domicilio ya tiene el máximo de residentes (2).', 'residente sobre el tope');
select is(
  tests.probar('admin.a@test.local',
    'insert into public.residentes (nombre, domicilio_id) values (''R3'', $1)',
    $$select current_setting('t.d')::bigint$$),
  'P0001', 'el tope aplica al administrador');

select lives_ok(
  format($$insert into public.tarjetas_acceso (fraccionamiento_id, domicilio_id, numero) values (%s, %s, '1')$$,
    tests.fid('fracc-a'), current_setting('t.d')),
  'tarjeta hasta el tope');
select throws_ok(
  format($$insert into public.tarjetas_acceso (fraccionamiento_id, domicilio_id, numero) values (%s, %s, '2')$$,
    tests.fid('fracc-a'), current_setting('t.d')),
  'P0001', 'Este domicilio ya tiene el máximo de tarjetas (1).', 'tarjeta sobre el tope');

select lives_ok(
  format($$insert into public.controles_acceso (fraccionamiento_id, domicilio_id, botones) values (%s, %s, '[{"boton":1,"rf_code":7,"boton_id":null}]')$$,
    tests.fid('fracc-a'), current_setting('t.d')),
  'control hasta el tope');
select throws_ok(
  format($$insert into public.controles_acceso (fraccionamiento_id, domicilio_id, botones) values (%s, %s, '[{"boton":1,"rf_code":7,"boton_id":null}]')$$,
    tests.fid('fracc-a'), current_setting('t.d')),
  'P0001', 'Este domicilio ya tiene el máximo de controles (1).', 'control sobre el tope');

select lives_ok(
  format($$insert into public.telefonos_acceso (fraccionamiento_id, domicilio_id, telefono)
    values (%s, %s, '5550000001'), (%s, %s, '5550000002')$$,
    tests.fid('fracc-a'), current_setting('t.d'), tests.fid('fracc-a'), current_setting('t.d')),
  'teléfonos hasta el tope de residentes');
select throws_ok(
  format($$insert into public.telefonos_acceso (fraccionamiento_id, domicilio_id, telefono) values (%s, %s, '5550000003')$$,
    tests.fid('fracc-a'), current_setting('t.d')),
  'P0001', 'Este domicilio ya tiene el máximo de teléfonos (2).', 'teléfono sobre el tope');

-- Mover filas entre domicilios ----------------------------------------------------------

with d as (
  insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  values (tests.fid('fracc-a'), 'Calle Tope 2', date '2026-01-01', tests.uid('admin.a@test.local')) returning id
)
select set_config('t.d2', (select id::text from d), false);

select throws_ok(
  format($$update public.tarjetas_acceso set domicilio_id = %s where domicilio_id = %s$$,
    current_setting('t.d2'), current_setting('t.d')),
  'P0001', 'No se puede mover a otro domicilio.', 'ni service-role mueve una tarjeta a otro domicilio');
select is(
  tests.probar('admin.a@test.local', 'update public.residentes set domicilio_id = $1',
    $$select current_setting('t.d2')::bigint$$) || '/' ||
  tests.probar('admin.a@test.local', 'update public.controles_acceso set domicilio_id = $1',
    $$select current_setting('t.d2')::bigint$$) || '/' ||
  tests.probar('admin.a@test.local', 'update public.telefonos_acceso set domicilio_id = $1',
    $$select current_setting('t.d2')::bigint$$),
  '42501/42501/42501', 'authenticated no tiene update de domicilio_id');
select is(
  tests.probar('admin.a@test.local', $q$update public.tarjetas_acceso set descripcion = 'X' where domicilio_id = $1$q$,
    $$select current_setting('t.d')::bigint$$),
  '1', 'el administrador sigue editando otras columnas');

select * from finish();
rollback;
