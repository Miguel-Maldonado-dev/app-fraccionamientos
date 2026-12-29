begin;
select plan(11);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Cuenta de servicio y un residente (usuario de la app) en fracc-a.
insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio, perfil_servicio_id, perfil_servicio_nombre)
  values (tests.fid('fracc-a'), 'Servicio basura', date '2026-01-01', tests.uid('admin.a@test.local'), true,
          '00000000-0000-0000-0000-0000000000aa', 'Servicio');
select set_config('t.svc', (select id::text from public.domicilios where direccion = 'Servicio basura'), true);
select set_config('t.norm', (select id::text from public.domicilios where direccion = 'Calle A 1'), true);

-- El PIN se habilita en el fraccionamiento (la cuenta de servicio hereda todo el catálogo).
insert into public.fraccionamiento_medios (fraccionamiento_id, medio) values (tests.fid('fracc-a'), 'pin');

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300001251@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values (tests.uid('3300001251@auth.internal'), '3300001251');
insert into public.residentes (fraccionamiento_id, domicilio_id, nombre, telefono, es_principal, user_id)
  values (tests.fid('fracc-a'), current_setting('t.svc')::bigint, 'Personal basura', '3300001251', true,
          tests.uid('3300001251@auth.internal'));
update public.domicilios set titular_id = tests.uid('3300001251@auth.internal')
  where id = current_setting('t.svc')::bigint;
update public.fraccionamientos set instalacion_id = gen_random_uuid() where id = tests.fid('fracc-a');

-- Estado de la app: acceso permitido y sin adeudo.
select tests.autenticar_como('3300001251@auth.internal');
select is((select e->>'acceso' || '/' || coalesce(e->>'motivo', '-') from (select public.estado_app_domicilio(current_setting('t.svc')::bigint) e) x),
  'activo/-', 'servicio: acceso activo sin motivo');
select is((select (e->>'moroso')::boolean from (select public.estado_app_domicilio(current_setting('t.svc')::bigint) e) x),
  false, 'servicio: sin adeudo');
select is((select (e->>'mostrar_pin')::boolean from (select public.estado_app_domicilio(current_setting('t.svc')::bigint) e) x),
  true, 'servicio: muestra PIN (medio del fraccionamiento)');
reset role;

-- Medios: se pueden dar de alta sin tipo de cuota.
select lives_ok(format($$insert into public.telefonos_acceso (fraccionamiento_id, domicilio_id, telefono) values (%s, %s, '3300001252')$$,
  tests.fid('fracc-a'), current_setting('t.svc')), 'servicio: alta de teléfono');
select lives_ok(format($$insert into public.tarjetas_acceso (fraccionamiento_id, domicilio_id, numero) values (%s, %s, '7001')$$,
  tests.fid('fracc-a'), current_setting('t.svc')), 'servicio: alta de tarjeta');
select lives_ok(format($$insert into public.pines_acceso (fraccionamiento_id, domicilio_id, pin) values (%s, %s, '4321')$$,
  tests.fid('fracc-a'), current_setting('t.svc')), 'servicio: alta de PIN');

-- Vista.
select is((select es_servicio from public.domicilios_info where id = current_setting('t.svc')::bigint), true, 'domicilios_info: es_servicio');
select is((select perfil_servicio_nombre from public.domicilios_info where id = current_setting('t.svc')::bigint), 'Servicio', 'domicilios_info: perfil_servicio_nombre');
select is((select medios from public.domicilios_info where id = current_setting('t.svc')::bigint), '{tarjeta,pin,telefono}'::public.medio_acceso[], 'domicilios_info: medios del servicio');
select is((select es_servicio from public.domicilios_info where id = current_setting('t.norm')::bigint), false, 'domicilios_info: normal no es servicio');

-- Domicilio normal: sin cambios (sin PIN, no moroso, mismas claves).
update public.residentes set user_id = tests.uid('3300001251@auth.internal'), es_principal = true where domicilio_id = current_setting('t.norm')::bigint;
select tests.autenticar_como('3300001251@auth.internal');
select is((select jsonb_build_object('acceso', e->>'acceso', 'mostrar_pin', e->'mostrar_pin', 'dom', e->'domicilio'->>'direccion')
           from (select public.estado_app_domicilio(current_setting('t.norm')::bigint) e) x),
  '{"acceso": "activo", "mostrar_pin": false, "dom": "Calle A 1"}'::jsonb, 'normal: estado sin cambios');
reset role;

select * from finish();
rollback;
