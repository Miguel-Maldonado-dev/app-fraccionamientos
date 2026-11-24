begin;
select plan(4);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select is(
  tests.probar('super@test.local',
    'insert into public.conceptos_recargo (fraccionamiento_id, nombre, monto_recargo) values ($1, ''Recargo consola'', 150)',
    $$select tests.fid('fracc-a')$$),
  '1', 'super admin crea un recargo en cualquier fraccionamiento');
insert into public.conceptos_recargo (fraccionamiento_id, nombre, monto_recargo)
values (tests.fid('fracc-a'), 'Recargo consola', 150);
select is(
  tests.probar('super@test.local',
    'update public.conceptos_recargo set monto_recargo = 175 where nombre = ''Recargo consola'' and fraccionamiento_id = $1',
    $$select tests.fid('fracc-a')$$),
  '1', 'super admin edita el recargo');
select is(
  tests.probar('super@test.local',
    'select 1 from public.conceptos_recargo where fraccionamiento_id = $1',
    $$select tests.fid('fracc-a')$$) <> '0',
  true, 'super admin ve los recargos del fraccionamiento');
select is(
  tests.probar('admin.a@test.local',
    'insert into public.conceptos_recargo (fraccionamiento_id, nombre, monto_recargo) values ($1, ''Ajeno'', 10)',
    $$select tests.fid('fracc-b')$$),
  '42501', 'administrador no crea recargos en otro fraccionamiento');

select * from finish();
rollback;
