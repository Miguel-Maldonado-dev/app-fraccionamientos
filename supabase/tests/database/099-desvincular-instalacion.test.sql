begin;
select plan(8);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Enlaces simulados con access-core en el fraccionamiento A.
update public.fraccionamientos set instalacion_id = gen_random_uuid(), instalacion_nombre = 'Inst A' where id = tests.fid('fracc-a');
update public.domicilios set titular_id = gen_random_uuid(), perfil_asignado_id = gen_random_uuid() where fraccionamiento_id = tests.fid('fracc-a');
update public.tarjetas_acceso set tarjeta_id = gen_random_uuid() where fraccionamiento_id = tests.fid('fracc-a');

select is(
  tests.probar('admin.a@test.local', format('select public.desvincular_instalacion(%s)', tests.fid('fracc-a'))),
  '42501', 'el administrador no puede desvincular');

select tests.autenticar_como('super@test.local');
select lives_ok(format('select public.desvincular_instalacion(%s)', tests.fid('fracc-a')), 'el super admin desvincula');
reset role;

select is((select instalacion_id from public.fraccionamientos where id = tests.fid('fracc-a')), null, 'sin instalación');
select is((select instalacion_nombre from public.fraccionamientos where id = tests.fid('fracc-a')), null, 'sin nombre de instalación');
select is((select count(*)::int from public.domicilios where fraccionamiento_id = tests.fid('fracc-a') and titular_id is not null), 0, 'titulares olvidados');
select is((select count(*)::int from public.domicilios where fraccionamiento_id = tests.fid('fracc-a') and perfil_asignado_id is not null), 0, 'permisos olvidados');
select is((select count(*)::int from public.tarjetas_acceso where fraccionamiento_id = tests.fid('fracc-a') and tarjeta_id is not null), 0, 'tarjetas olvidadas');
select ok((select count(*) from public.domicilios where fraccionamiento_id = tests.fid('fracc-a')) > 0, 'los domicilios se conservan');

select * from finish();
rollback;
