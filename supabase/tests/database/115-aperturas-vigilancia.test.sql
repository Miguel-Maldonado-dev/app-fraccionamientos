begin;
-- Rol vigilancia (spec 2026-11-30 §4.4): bitácora de aperturas desde caseta en aperturas_remotas.
select plan(7);

select tests.crear_escenario();

-- Sin domicilio (nullable), con origen/motivo/nota. Otro guardia = uuid ajeno; una de la app del mismo fraccionamiento.
insert into public.aperturas_remotas (fraccionamiento_id, domicilio_id, user_id, resultado, origen, motivo, nota)
  values (tests.fid('fracc-a'), null, tests.uid('vigilancia.a@test.local'), 'opened', 'vigilancia', 'emergencia', null),
         (tests.fid('fracc-a'), null, tests.uid('vigilancia.a@test.local'), 'denied', 'vigilancia', 'otro', 'Pipa de agua'),
         (tests.fid('fracc-a'), null, gen_random_uuid(), 'opened', 'vigilancia', 'paqueteria', null),
         (tests.fid('fracc-a'), 1, tests.uid('vigilancia.a@test.local'), 'opened', 'app', null, null),
         (tests.fid('fracc-b'), null, tests.uid('vigilancia.b@test.local'), 'opened', 'vigilancia', 'visita', null);

select is(
  (select origen from public.aperturas_remotas where fraccionamiento_id = tests.fid('fracc-a') and domicilio_id = 1),
  'app', 'origen por omisión: app');

select is(
  tests.probar('vigilancia.a@test.local', 'select count(*) from public.aperturas_remotas where created_at = now()') || '/' ||
  tests.probar('vigilancia.b@test.local', 'select count(*) from public.aperturas_remotas where created_at = now()') || '/' ||
  tests.probar('admin.a@test.local', 'select count(*) from public.aperturas_remotas where created_at = now()') || '/' ||
  tests.probar('admin.b@test.local', 'select count(*) from public.aperturas_remotas where created_at = now()') || '/' ||
  tests.probar('tesorero.a@test.local', 'select count(*) from public.aperturas_remotas where created_at = now()') || '/' ||
  tests.probar('super@test.local', 'select count(*) from public.aperturas_remotas where created_at = now()'),
  '2/1/4/1/0/5', 'vigilancia lee solo las suyas de caseta; administrador todas las de su fraccionamiento');

select is(
  tests.probar('vigilancia.a@test.local',
    format($q$insert into public.aperturas_remotas (fraccionamiento_id, user_id, resultado, origen)
      values (%s, %L, 'opened', 'vigilancia')$q$, tests.fid('fracc-a'), tests.uid('vigilancia.a@test.local'))),
  '42501', 'vigilancia no escribe la bitácora');

select throws_ok(
  format($q$insert into public.aperturas_remotas (fraccionamiento_id, user_id, resultado, origen) values (%s, gen_random_uuid(), 'opened', 'caseta')$q$,
    tests.fid('fracc-a')),
  '23514', null, 'origen solo app o vigilancia');
select throws_ok(
  format($q$insert into public.aperturas_remotas (fraccionamiento_id, user_id, resultado, origen, motivo) values (%s, gen_random_uuid(), 'opened', 'vigilancia', 'fiesta')$q$,
    tests.fid('fracc-a')),
  '23514', null, 'motivo de la lista');
select throws_ok(
  format($q$insert into public.aperturas_remotas (fraccionamiento_id, user_id, resultado, origen, motivo, nota) values (%s, gen_random_uuid(), 'opened', 'vigilancia', 'otro', %L)$q$,
    tests.fid('fracc-a'), repeat('x', 121)),
  '23514', null, 'nota de hasta 120 caracteres');

select is(private.aperturas_recientes(tests.uid('vigilancia.a@test.local'), 60), 3,
  'el límite cuenta las aperturas del usuario (app y caseta)');

select * from finish();
rollback;
