begin;
-- Paginación de Movimientos y Pagos (migración 20261207090000): búsqueda y totales en SQL
-- que coinciden con la suma de filas y respetan la RLS (aislamiento por fraccionamiento).
select plan(18);

select tests.crear_escenario();
select tests.crear_datos_negocio();

insert into public.movimientos_financieros (fraccionamiento_id, tipo_id, descripcion, importe, metodo_pago_id, user_id, fecha_movimiento)
select tests.fid('fracc-a'), t.tipo, t.descr, t.importe, 1, tests.uid('tesorero.a@test.local'), t.fecha
from (values
  (1, 'Pag-test Cuota Ágil', 250.50, date '2026-03-02'),
  (2, 'Pag-test Jardinería', 120, date '2026-03-10'),
  (2, 'Pag-test Luz', 80, date '2025-07-01')) as t(tipo, descr, importe, fecha);
insert into public.movimientos_financieros (fraccionamiento_id, tipo_id, descripcion, importe, metodo_pago_id, user_id, fecha_movimiento)
values (tests.fid('fracc-b'), 2, 'Pag-test Jardinería B', 999, 1, tests.uid('tesorero.b@test.local'), date '2026-03-10');

-- Tesorero A: los totales coinciden con la suma de las filas que ve.
select tests.autenticar_como('tesorero.a@test.local');
select is(
  (select row(ingresos, egresos, total)::text from public.resumen_movimientos()),
  (select row(coalesce(sum(importe) filter (where tipo_id = 1), 0), coalesce(sum(importe) filter (where tipo_id = 2), 0), count(*))::text
     from public.movimientos_info),
  'resumen_movimientos sin filtros = suma de movimientos_info');
select is((select count(*) from public.buscar_movimientos()), (select count(*) from public.movimientos_info),
  'buscar_movimientos sin filtros devuelve todas las filas visibles');
select is((select array_agg(descripcion order by id) from public.buscar_movimientos(p_q => 'JARDINERIA')),
  array['Pag-test Jardinería'], 'búsqueda sin acentos ni mayúsculas, solo de A');
select is((select array_agg(descripcion order by id) from public.buscar_movimientos(p_q => 'agil')),
  array['Pag-test Cuota Ágil'], 'búsqueda ignora acentos');
select is(
  (select row(ingresos, egresos, total)::text from public.resumen_movimientos(p_q => 'pag-test', p_tipo => 2)),
  row(0::numeric, 200::numeric, 2::bigint)::text, 'resumen filtrado por búsqueda y tipo');
select is(
  (select row(ingresos, egresos, total)::text from public.resumen_movimientos(p_q => 'pag-test', p_anio => 2026, p_mes => 3)),
  row(250.50::numeric, 120::numeric, 2::bigint)::text, 'resumen filtrado por año y mes');
select ok(2025 = any(array(select public.anios_movimientos())) and 2026 = any(array(select public.anios_movimientos())),
  'anios_movimientos lista los años');
reset role;

-- Tesorero B no ve lo de A.
select tests.autenticar_como('tesorero.b@test.local');
select is((select array_agg(descripcion) from public.buscar_movimientos(p_q => 'pag-test')),
  array['Pag-test Jardinería B'], 'tesorero.b solo encuentra lo de B');
select is(
  (select row(ingresos, egresos, total)::text from public.resumen_movimientos(p_q => 'pag-test')),
  row(0::numeric, 999::numeric, 1::bigint)::text, 'resumen de B no suma lo de A');
reset role;

-- Vigilancia no lee movimientos; anon no ejecuta.
select tests.autenticar_como('vigilancia.a@test.local');
select is((select total from public.resumen_movimientos()), 0::bigint, 'vigilancia.a no suma movimientos');
reset role;
set local role anon;
select throws_ok($$select * from public.resumen_movimientos()$$, '42501', null, 'anon no ejecuta resumen_movimientos');
select throws_ok($$select * from public.buscar_pagos()$$, '42501', null, 'anon no ejecuta buscar_pagos');
reset role;

-- Pagos.
insert into public.pagos (fraccionamiento_id, domicilio_id, fecha_pago, metodo_pago_id, user_id, importe)
select tests.fid('fracc-a'), d.id, date '2026-04-01', 1, tests.uid('tesorero.a@test.local'), 300
from public.domicilios d where d.fraccionamiento_id = tests.fid('fracc-a');

select tests.autenticar_como('tesorero.a@test.local');
select is(
  (select row(total, importe)::text from public.resumen_pagos()),
  (select row(count(*), coalesce(sum(importe), 0))::text from public.pagos_info),
  'resumen_pagos sin filtros = suma de pagos_info');
select is((select count(*) from public.buscar_pagos(p_q => 'calle a 1')), (select count(*) from public.pagos_info),
  'búsqueda por domicilio');
select is((select count(*) from public.buscar_pagos(p_q => 'calle b')), 0::bigint, 'no encuentra domicilios de B');
select is((select row(total, importe)::text from public.resumen_pagos(p_anio => 2026, p_mes => 4)),
  row(1::bigint, 300::numeric)::text, 'resumen_pagos filtrado por periodo');
select ok((select 2026 = any(anios) from public.opciones_pagos()), 'opciones_pagos lista los años');
reset role;

select tests.autenticar_como('tesorero.b@test.local');
select is((select total from public.resumen_pagos(p_anio => 2026, p_mes => 4)), 0::bigint, 'tesorero.b no suma pagos de A');
reset role;

select * from finish();
rollback;
