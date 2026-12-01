begin;
-- Rol vigilancia, correcciones finales (migración 20261206090400):
-- reglas_cobro, perfiles ajenos y domicilios/domicilios_info cerrados para vigilancia; los demás roles
-- (y el residente de la app) conservan su lectura; mascara_telefono sin execute para clientes;
-- desvincular_instalacion limpia el titular y el perfil de vigilancia.
select plan(25);

select tests.crear_escenario();
select tests.crear_datos_negocio();

insert into public.reglas_cobro (fraccionamiento_id, dias_gracia)
  values (tests.fid('fracc-a'), 3)
  on conflict (fraccionamiento_id) do nothing;

-- Residente de la app con un domicilio de A.
select set_config('t.a1', (select min(id)::text from public.domicilios where fraccionamiento_id = tests.fid('fracc-a')), false);
insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300009116@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300009116@auth.internal'), '3300009116');
update public.residentes set user_id = tests.uid('3300009116@auth.internal')
  where domicilio_id = current_setting('t.a1')::bigint;

-- Conteos esperados como postgres (solo del fraccionamiento A del escenario).
select set_config('t.perfiles_a', (select count(*)::text from public.perfiles where fraccionamiento_id = tests.fid('fracc-a')), false);
select set_config('t.doms_a', (select count(*)::text from public.domicilios where fraccionamiento_id = tests.fid('fracc-a')), false);

-- Vigilancia ---------------------------------------------------------------------------------------
select tests.autenticar_como('vigilancia.a@test.local');
select is_empty($$select * from public.reglas_cobro$$, 'vigilancia.a: reglas_cobro sin filas');
select is((select count(*) from public.perfiles), 1::bigint, 'vigilancia.a: solo ve un perfil');
select is((select id from public.perfiles), tests.uid('vigilancia.a@test.local'), 'vigilancia.a: ese perfil es el propio');
select is_empty($$select * from public.domicilios$$, 'vigilancia.a: domicilios sin filas');
select is_empty($$select * from public.domicilios_info$$, 'vigilancia.a: domicilios_info sin filas');
select is((select count(*) from public.domicilios_vigilancia(null)), current_setting('t.doms_a')::bigint,
  'vigilancia.a: la RPC domicilios_vigilancia sigue devolviendo sus domicilios');
select isnt_empty($$select * from public.fraccionamientos$$, 'vigilancia.a: sigue leyendo su fraccionamiento');
reset role;

-- Los demás roles conservan sus lecturas ----------------------------------------------------------
select tests.autenticar_como('admin.a@test.local');
select isnt_empty($$select * from public.reglas_cobro$$, 'admin.a lee reglas_cobro');
select is((select count(*) from public.perfiles where fraccionamiento_id = tests.fid('fracc-a')),
  current_setting('t.perfiles_a')::bigint, 'admin.a lee todos los perfiles de A');
select is((select count(*) from public.domicilios), current_setting('t.doms_a')::bigint, 'admin.a lee domicilios');
select isnt_empty($$select * from public.domicilios_info$$, 'admin.a lee domicilios_info');
reset role;

select tests.autenticar_como('tesorero.a@test.local');
select isnt_empty($$select * from public.reglas_cobro$$, 'tesorero.a lee reglas_cobro');
select is((select count(*) from public.perfiles where fraccionamiento_id = tests.fid('fracc-a')),
  current_setting('t.perfiles_a')::bigint, 'tesorero.a lee todos los perfiles de A');
select is((select count(*) from public.domicilios), current_setting('t.doms_a')::bigint, 'tesorero.a lee domicilios');
reset role;

select tests.autenticar_como('comite.a@test.local');
select isnt_empty($$select * from public.reglas_cobro$$, 'comite.a lee reglas_cobro');
select is((select count(*) from public.perfiles where fraccionamiento_id = tests.fid('fracc-a')),
  current_setting('t.perfiles_a')::bigint, 'comite.a lee todos los perfiles de A');
select isnt_empty($$select * from public.domicilios_info$$, 'comite.a lee domicilios_info');
reset role;

select tests.autenticar_como('3300009116@auth.internal');
select is((select array_agg(id) from public.domicilios), array[current_setting('t.a1')::bigint],
  'el residente sigue leyendo su domicilio');
reset role;

-- mascara_telefono: sin execute para clientes ------------------------------------------------------
select ok(not has_function_privilege('anon', 'private.mascara_telefono(text)', 'execute'), 'anon sin execute en mascara_telefono');
select ok(not has_function_privilege('authenticated', 'private.mascara_telefono(text)', 'execute'),
  'authenticated sin execute en mascara_telefono');

-- desvincular_instalacion limpia titular y perfil de vigilancia -----------------------------------
select set_config('request.jwt.claims', '', true);
update public.fraccionamientos
  set instalacion_id = gen_random_uuid(), instalacion_nombre = 'Inst',
      titular_vigilancia_id = '00000000-0000-0000-0000-0000000000aa', perfil_vigilancia_id = '00000000-0000-0000-0000-0000000000cc'
  where id = tests.fid('fracc-a');
update public.fraccionamientos
  set instalacion_id = gen_random_uuid(), instalacion_nombre = 'Inst B',
      titular_vigilancia_id = '00000000-0000-0000-0000-0000000000bb', perfil_vigilancia_id = '00000000-0000-0000-0000-0000000000dd'
  where id = tests.fid('fracc-b');
select tests.autenticar_como('super@test.local');
select lives_ok(format('select public.desvincular_instalacion(%s)', tests.fid('fracc-a')), 'super desvincula A');
reset role;
select is((select titular_vigilancia_id from public.fraccionamientos where id = tests.fid('fracc-a')), null,
  'A sin titular de vigilancia');
select is((select perfil_vigilancia_id from public.fraccionamientos where id = tests.fid('fracc-a')), null,
  'A sin perfil de vigilancia');
select is((select instalacion_id from public.fraccionamientos where id = tests.fid('fracc-a')), null, 'A sin instalación');
select is((select titular_vigilancia_id || '/' || perfil_vigilancia_id from public.fraccionamientos where id = tests.fid('fracc-b')),
  '00000000-0000-0000-0000-0000000000bb/00000000-0000-0000-0000-0000000000dd', 'B conserva su configuración de vigilancia');

select * from finish();
rollback;
