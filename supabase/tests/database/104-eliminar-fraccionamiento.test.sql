begin;
select plan(11);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select set_config('t.fa', tests.fid('fracc-a')::text, false);
select set_config('t.fb', tests.fid('fracc-b')::text, false);

-- Un usuario con residencia en A y en B (debe conservarse en B).
insert into public.cuentas_residente (user_id, telefono) values (tests.uid('tesorero.b@test.local'), '5550000001');
insert into public.residentes (fraccionamiento_id, nombre, telefono, domicilio_id, es_principal, user_id)
  select current_setting('t.fa')::bigint, 'Mixto A', '5550000001', min(id), false, tests.uid('tesorero.b@test.local')
  from public.domicilios where fraccionamiento_id = current_setting('t.fa')::bigint;

-- Permisos y candados ------------------------------------------------------------------

select is(
  tests.probar('admin.a@test.local', 'select public.eliminar_fraccionamiento($1)', $$select current_setting('t.fa')::bigint$$),
  '42501', 'administrador no puede eliminar');
select is(
  tests.probar('super@test.local', 'select public.eliminar_fraccionamiento($1)', $$select current_setting('t.fa')::bigint$$),
  'P0001', 'activo -> P0001');
select is(
  tests.probar('super@test.local', 'select public.eliminar_fraccionamiento($1)', 'select -1::bigint'),
  'P0002', 'inexistente -> P0002');
select is(
  tests.probar('admin.a@test.local', 'select public.resumen_eliminar_fraccionamiento($1)', $$select current_setting('t.fa')::bigint$$),
  '42501', 'administrador no ve el resumen');

update public.fraccionamientos set activo = false where id = current_setting('t.fa')::bigint;

select tests.autenticar_como('super@test.local');
select ok(
  (select (r->>'domicilios')::int > 0 and (r->>'pagos')::int > 0 and (r->>'cuentas')::int > 0 and r->>'activo' = 'false'
   from public.resumen_eliminar_fraccionamiento(current_setting('t.fa')::bigint) r),
  'resumen cuenta domicilios, pagos y cuentas');
select set_config('t.usuarios', public.eliminar_fraccionamiento(current_setting('t.fa')::bigint)::text, false);
reset role;

-- Resultado ------------------------------------------------------------------------------

select is((select count(*)::int from public.fraccionamientos where id = current_setting('t.fa')::bigint), 0,
  'el fraccionamiento ya no existe');
select is(
  (select coalesce(sum(n), 0)::int from (
     select (xpath('/row/n/text()', query_to_xml(format(
       'select count(*) as n from %I.%I where fraccionamiento_id = %s', c.table_schema, c.table_name,
       current_setting('t.fa')), false, true, '')))[1]::text::int as n
     from information_schema.columns c
     join information_schema.tables t using (table_schema, table_name)
     where c.column_name = 'fraccionamiento_id' and c.table_schema = 'public' and t.table_type = 'BASE TABLE'
   ) x),
  0, 'ninguna tabla conserva filas del fraccionamiento');
select ok(current_setting('t.usuarios')::uuid[] @> array[tests.uid('admin.a@test.local')],
  'devuelve al personal para borrar sus cuentas');
select ok(current_setting('t.usuarios')::uuid[] @> array[tests.uid('tesorero.b@test.local')],
  'devuelve al residente mixto (la app decide si conservarlo)');
select ok(
  (select count(*) > 0 from public.domicilios where fraccionamiento_id = current_setting('t.fb')::bigint)
  and (select count(*) > 0 from public.pagos where fraccionamiento_id = current_setting('t.fb')::bigint)
  and (select count(*) > 0 from public.perfiles where id = tests.uid('tesorero.b@test.local')),
  'otro fraccionamiento queda intacto');
select is((select count(*)::int from public.perfiles where id = tests.uid('admin.a@test.local')), 0,
  'perfil del personal borrado');

select * from finish();
rollback;
