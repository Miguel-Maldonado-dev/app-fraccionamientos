begin;
select plan(6);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select is((select max_domicilios from public.fraccionamientos where id = tests.fid('fracc-a')), 150,
  'por defecto 150 domicilios');
select is(
  tests.probar('admin.a@test.local', 'update public.fraccionamientos set max_domicilios = 500'),
  '42501', 'el administrador no cambia el tope');
select is(
  tests.probar('super@test.local', 'update public.fraccionamientos set max_domicilios = 0 where id = $1',
    $$select tests.fid('fracc-a')$$), '23514', 'tope fuera de 1..10000 -> 23514');

-- Tope = domicilios actuales: el siguiente se rechaza con mensaje claro.
update public.fraccionamientos
  set max_domicilios = (select count(*) from public.domicilios where fraccionamiento_id = tests.fid('fracc-a'))
  where id = tests.fid('fracc-a');
select throws_ok(
  format($q$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by) values (%s, 'Extra 1', current_date, %L)$q$,
    tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  'P0001',
  format('Este fraccionamiento ya tiene el máximo de domicilios (%s).',
    (select max_domicilios from public.fraccionamientos where id = tests.fid('fracc-a'))),
  'al llegar al tope se rechaza el alta');
select lives_ok(
  format($q$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by) values (%s, 'Extra B', current_date, %L)$q$,
    tests.fid('fracc-b'), tests.uid('admin.b@test.local')),
  'otro fraccionamiento no se ve afectado');

-- Bajar el tope por debajo de lo existente no borra nada.
update public.fraccionamientos set max_domicilios = 1 where id = tests.fid('fracc-b');
select ok((select count(*) from public.domicilios where fraccionamiento_id = tests.fid('fracc-b')) >= 2,
  'bajar el tope no borra domicilios');

select * from finish();
rollback;
