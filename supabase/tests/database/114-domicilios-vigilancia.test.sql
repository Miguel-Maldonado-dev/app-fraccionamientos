begin;
-- Rol vigilancia (spec 2026-11-30 §4.2): RPC domicilios_vigilancia y bitácora de teléfonos.
select plan(15);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Teléfono con formato para la máscara y un domicilio sin residente principal.
update public.residentes set telefono = '(614) 123-4567' where fraccionamiento_id = tests.fid('fracc-a');
insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  values (tests.fid('fracc-a'), 'Calle Sin Residente', date '2026-01-01', tests.uid('admin.a@test.local'));

-- Vigilancia ya no lee la tabla domicilios (20261206090400): el id y la morosidad se leen como postgres.
select set_config('t.a1', (select id::text from public.domicilios
  where direccion = 'Calle A 1' and fraccionamiento_id = tests.fid('fracc-a')), false);
select set_config('t.a1_moroso', private.moroso_efectivo(current_setting('t.a1')::bigint)::text, false);

select tests.autenticar_como('vigilancia.a@test.local');
select is((select count(*)::int from public.domicilios_vigilancia(null)), 2,
  'vigilancia.a ve los domicilios de su fraccionamiento');
select is((select telefono_mascara from public.domicilios_vigilancia(null) where direccion = 'Calle A 1'),
  '614 *** **67', 'teléfono enmascarado: 3 primeros y 2 últimos');
select is((select residente_principal from public.domicilios_vigilancia(null) where direccion = 'Calle A 1'),
  'Residente A', 'nombre del residente principal');
select ok((select tiene_telefono from public.domicilios_vigilancia(null) where direccion = 'Calle A 1'), 'tiene_telefono');
select ok(not (select tiene_telefono from public.domicilios_vigilancia(null) where direccion = 'Calle Sin Residente'),
  'sin residente principal: sin teléfono');
select is((select telefono_mascara from public.domicilios_vigilancia(null) where direccion = 'Calle Sin Residente'),
  null, 'sin residente principal: máscara null');
select is((select count(*)::int from public.domicilios_vigilancia('residente a')), 1, 'búsqueda por nombre');
select is((select count(*)::int from public.domicilios_vigilancia('SIN RES')), 1, 'búsqueda por dirección');
select is_empty($$select * from public.domicilios_vigilancia(null) where direccion like 'Calle B%'$$,
  'vigilancia.a no ve domicilios del fraccionamiento B');
select is((select acceso_activo from public.domicilios_vigilancia(null) where direccion = 'Calle A 1'),
  not current_setting('t.a1_moroso')::boolean,
  'acceso_activo = not moroso_efectivo');
reset role;

update public.domicilios set acceso_forzado = 'inactivo' where direccion = 'Calle A 1';
select tests.autenticar_como('vigilancia.a@test.local');
select ok(not (select acceso_activo from public.domicilios_vigilancia(null) where direccion = 'Calle A 1'),
  'acceso forzado inactivo: acceso restringido');
-- Bitácora: vigilancia no escribe ni lee.
select throws_ok(
  format('insert into public.consultas_telefono_vigilancia (fraccionamiento_id, user_id, domicilio_id) values (%s, %L, %s)',
    tests.fid('fracc-a'), tests.uid('vigilancia.a@test.local'),
    current_setting('t.a1')::bigint),
  '42501', null, 'vigilancia no escribe la bitácora');
reset role;

-- Otros roles: la RPC no devuelve filas.
select tests.autenticar_como('admin.a@test.local');
select is_empty($$select * from public.domicilios_vigilancia(null)$$, 'admin.a: RPC vacía');
reset role;

insert into public.consultas_telefono_vigilancia (fraccionamiento_id, user_id, domicilio_id)
  select d.fraccionamiento_id, tests.uid('vigilancia.' || right(f.slug, 1) || '@test.local'), d.id
  from public.domicilios d join public.fraccionamientos f on f.id = d.fraccionamiento_id
  where f.slug in ('fracc-a', 'fracc-b') and d.direccion like 'Calle _ 1';

select tests.autenticar_como('admin.a@test.local');
select results_eq($$select fraccionamiento_id from public.consultas_telefono_vigilancia$$,
  format('values (%s::bigint)', tests.fid('fracc-a')), 'admin.a lee solo la bitácora de su fraccionamiento');
reset role;
select tests.autenticar_como('vigilancia.a@test.local');
select is_empty($$select * from public.consultas_telefono_vigilancia$$, 'vigilancia no lee la bitácora');
reset role;

select * from finish();
rollback;
