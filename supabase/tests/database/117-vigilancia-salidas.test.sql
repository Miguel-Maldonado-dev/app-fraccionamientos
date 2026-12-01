begin;
-- Salidas de vigilancia (migración 20261206090500): RLS por rol, aislamiento por fraccionamiento,
-- columnas de salida en aperturas_remotas y limpieza en desvincular_instalacion.
select plan(22);

select tests.crear_escenario();

insert into public.vigilancia_salidas (fraccionamiento_id, salida_id, nombre, orden) values
  (tests.fid('fracc-a'), 'sal-a1', 'Pluma', 0),
  (tests.fid('fracc-a'), 'sal-a2', 'Peatonal', 1),
  (tests.fid('fracc-b'), 'sal-b1', 'Portón B', 0);

-- Vigilancia y administrador leen solo las de su fraccionamiento.
select tests.autenticar_como('vigilancia.a@test.local');
select is((select array_agg(salida_id order by orden) from public.vigilancia_salidas), array['sal-a1', 'sal-a2'],
  'vigilancia.a lee solo las salidas de A');
select throws_ok($$insert into public.vigilancia_salidas (fraccionamiento_id, salida_id, nombre)
  values (tests.fid('fracc-a'), 'x', 'X')$$, '42501', null, 'vigilancia.a no inserta');
update public.vigilancia_salidas set nombre = 'Hack';
select is((select count(*) from public.vigilancia_salidas where nombre = 'Hack'), 0::bigint, 'vigilancia.a no actualiza');
delete from public.vigilancia_salidas;
reset role;
select is((select count(*) from public.vigilancia_salidas where fraccionamiento_id = tests.fid('fracc-a')), 2::bigint,
  'vigilancia.a no borra');

select tests.autenticar_como('vigilancia.b@test.local');
select is((select array_agg(salida_id) from public.vigilancia_salidas), array['sal-b1'], 'vigilancia.b lee solo las de B');
reset role;

select tests.autenticar_como('admin.a@test.local');
select is((select array_agg(salida_id order by orden) from public.vigilancia_salidas), array['sal-a1', 'sal-a2'],
  'admin.a lee las de A');
select throws_ok($$insert into public.vigilancia_salidas (fraccionamiento_id, salida_id, nombre)
  values (tests.fid('fracc-a'), 'x', 'X')$$, '42501', null, 'admin.a no inserta');
delete from public.vigilancia_salidas;
reset role;
select is((select count(*) from public.vigilancia_salidas where fraccionamiento_id = tests.fid('fracc-a')), 2::bigint,
  'admin.a no borra');

select tests.autenticar_como('admin.b@test.local');
select is((select array_agg(salida_id) from public.vigilancia_salidas), array['sal-b1'], 'admin.b lee solo las de B');
reset role;

select tests.autenticar_como('tesorero.a@test.local');
select is_empty($$select * from public.vigilancia_salidas$$, 'tesorero.a no lee');
reset role;
select tests.autenticar_como('comite.a@test.local');
select is_empty($$select * from public.vigilancia_salidas$$, 'comite.a no lee');
reset role;
select tests.autenticar_como('inactivo.a@test.local');
select is_empty($$select * from public.vigilancia_salidas$$, 'inactivo.a no lee');
reset role;
select tests.autenticar_como('admin.c@test.local');
select is((select count(*) from public.vigilancia_salidas where salida_id in ('sal-a1', 'sal-a2', 'sal-b1')), 0::bigint,
  'admin.c no lee las de A ni B');
reset role;

set local role anon;
select throws_ok($$select * from public.vigilancia_salidas$$, '42501', null, 'anon sin acceso');
reset role;

-- Super admin lee y escribe.
select tests.autenticar_como('super@test.local');
select is((select count(*) from public.vigilancia_salidas where salida_id in ('sal-a1', 'sal-a2', 'sal-b1')), 3::bigint,
  'super lee todas');
select lives_ok($$insert into public.vigilancia_salidas (fraccionamiento_id, salida_id, nombre, orden)
  values (tests.fid('fracc-a'), 'sal-a3', 'Salida 3', 2)$$, 'super inserta');
select lives_ok($$update public.vigilancia_salidas set nombre = 'Pluma norte' where salida_id = 'sal-a1'$$, 'super actualiza');
select lives_ok($$delete from public.vigilancia_salidas where salida_id = 'sal-a3'$$, 'super borra');
select throws_ok($$insert into public.vigilancia_salidas (fraccionamiento_id, salida_id, nombre)
  values (tests.fid('fracc-a'), 'sal-a1', 'Dup')$$, '23505', null, 'salida única por fraccionamiento');
select throws_ok($$insert into public.vigilancia_salidas (fraccionamiento_id, salida_id, nombre)
  values (tests.fid('fracc-a'), 'sal-a9', repeat('x', 41))$$, '23514', null, 'nombre de máximo 40');
reset role;

-- aperturas_remotas registra la salida.
select has_column('public', 'aperturas_remotas', 'salida_nombre', 'aperturas_remotas.salida_nombre');

-- desvincular_instalacion borra las salidas de A y deja las de B.
select set_config('request.jwt.claims', '', true);
select tests.autenticar_como('super@test.local');
select public.desvincular_instalacion(tests.fid('fracc-a'));
reset role;
select is(
  (select count(*) from public.vigilancia_salidas where fraccionamiento_id = tests.fid('fracc-a'))::text || '/' ||
  (select count(*) from public.vigilancia_salidas where fraccionamiento_id = tests.fid('fracc-b'))::text,
  '0/1', 'desvincular borra las salidas de A y conserva las de B');

select * from finish();
rollback;
