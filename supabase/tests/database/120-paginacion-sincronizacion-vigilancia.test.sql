begin;
-- Migración 20261207090200: tareas abiertas con dirección, última tarea por entidad y
-- domicilios_vigilancia paginada. Los conteos se comparan con la tabla base para el mismo rol.
select plan(17);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select set_config('t.a1', (select id::text from public.domicilios
  where direccion = 'Calle A 1' and fraccionamiento_id = tests.fid('fracc-a')), false);
select set_config('t.b1', (select id::text from public.domicilios
  where fraccionamiento_id = tests.fid('fracc-b') order by id limit 1), false);

-- Domicilio de A: una tarea vieja con error y una nueva pendiente (la última); B: una con error.
insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion, estado, ultimo_error, created_at)
values
  (tests.fid('fracc-a'), current_setting('t.a1')::bigint, 'domicilio', current_setting('t.a1')::bigint, 'crear', 'error', 'viejo', now() - interval '1 day'),
  (tests.fid('fracc-a'), current_setting('t.a1')::bigint, 'domicilio', current_setting('t.a1')::bigint, 'actualizar', 'pendiente', null, now() + interval '1 hour'),
  (tests.fid('fracc-b'), current_setting('t.b1')::bigint, 'domicilio', current_setting('t.b1')::bigint, 'crear', 'error', 'b', now());

-- Domicilios con orden natural para la paginación de vigilancia.
insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
select tests.fid('fracc-a'), 'Zeta ' || g, date '2026-01-01', tests.uid('admin.a@test.local')
from generate_series(1, 12) g;

-- Administrador A ----------------------------------------------------------------------
select tests.autenticar_como('admin.a@test.local');
select is((select count(*) from public.sincronizaciones_abiertas),
  (select count(*) from public.sincronizaciones_acceso where estado <> 'ok'),
  'sincronizaciones_abiertas = tareas no ok visibles');
select is((select count(*) from public.sincronizaciones_abiertas where fraccionamiento_id <> tests.fid('fracc-a')), 0::bigint,
  'admin.a no ve tareas de B');
select is((select direccion from public.sincronizaciones_abiertas where ultimo_error = 'viejo'), 'Calle A 1',
  'la tarea trae la dirección del domicilio');
select is((select estado from public.sincronizaciones_ultimas
    where entidad = 'domicilio' and entidad_id = current_setting('t.a1')::bigint), 'pendiente',
  'sincronizaciones_ultimas devuelve la tarea más reciente');
select is((select count(*) from public.sincronizaciones_ultimas
    where entidad = 'domicilio' and entidad_id = current_setting('t.a1')::bigint), 1::bigint,
  'una sola fila por entidad');
select is((select count(*) from public.sincronizaciones_ultimas),
  (select count(distinct (entidad, entidad_id)) from public.sincronizaciones_acceso where entidad_id is not null),
  'una fila por entidad visible');
select is((select count(*) from public.domicilios_vigilancia()), 0::bigint, 'domicilios_vigilancia vacía para administrador');
reset role;

-- Vigilancia A: sin acceso a la cola ---------------------------------------------------
select tests.autenticar_como('vigilancia.a@test.local');
select is((select count(*) from public.sincronizaciones_abiertas) + (select count(*) from public.sincronizaciones_ultimas), 0::bigint,
  'vigilancia no lee la cola de sincronización');

select is((select count(*) from public.domicilios_vigilancia(p_limite => 5)), 5::bigint, 'p_limite acota la página');
select is((select max(total) from public.domicilios_vigilancia(p_limite => 5)),
  (select count(*) from public.domicilios_vigilancia(p_limite => 100)), 'total = todos los domicilios del fraccionamiento');
select is((select array_agg(direccion) from public.domicilios_vigilancia('zeta', 0, 3)),
  array['Zeta 1', 'Zeta 2', 'Zeta 3'], 'orden natural por dirección');
select is((select array_agg(direccion) from public.domicilios_vigilancia('zeta', 9, 50)),
  array['Zeta 10', 'Zeta 11', 'Zeta 12'], 'p_desde avanza la página');
select is((select count(*) from public.domicilios_vigilancia('zeta', 50, 50)), 0::bigint, 'página fuera de rango vacía');
select is((select count(*) from public.domicilios_vigilancia(p_limite => 1000)),
  least(100, (select max(total) from public.domicilios_vigilancia()))::bigint, 'el límite máximo es 100');
select is((select array_agg(direccion) from public.domicilios_vigilancia('ZÉTA 12')), array['Zeta 12'],
  'búsqueda sin acentos ni mayúsculas');
reset role;

-- Aislamiento --------------------------------------------------------------------------
select tests.autenticar_como('admin.b@test.local');
select is((select count(*) from public.sincronizaciones_abiertas where fraccionamiento_id = tests.fid('fracc-a'))
  + (select count(*) from public.sincronizaciones_ultimas where entidad_id = current_setting('t.a1')::bigint), 0::bigint,
  'admin.b no ve la cola de A');
reset role;

set local role anon;
select throws_ok($$select * from public.sincronizaciones_abiertas$$, '42501', null, 'anon sin acceso');
reset role;

select * from finish();
rollback;
