begin;
select plan(4);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select set_config('t.a1', (select min(id)::text from public.domicilios where fraccionamiento_id = tests.fid('fracc-a')), false);

insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300001061@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values
  (tests.uid('3300001061@auth.internal'), '3300001061');
update public.residentes set user_id = tests.uid('3300001061@auth.internal')
  where domicilio_id = current_setting('t.a1')::bigint;

create function pg_temp.estado() returns jsonb language sql as $$
  select public.estado_app_domicilio(current_setting('t.a1')::bigint)
$$;

-- Ajuste manual a activo: activo sin motivo (aunque tenga adeudo).
update public.domicilios set acceso_forzado = 'activo' where id = current_setting('t.a1')::bigint;
select tests.autenticar_como('3300001061@auth.internal');
select is((select e->>'acceso' || '/' || coalesce(e->>'motivo', '-') from pg_temp.estado() e), 'activo/-',
  'forzado activo -> activo sin motivo');
reset role;

-- Ajuste manual a inactivo: inactivo por la administración.
update public.domicilios set acceso_forzado = 'inactivo' where id = current_setting('t.a1')::bigint;
select tests.autenticar_como('3300001061@auth.internal');
select is((select e->>'acceso' || '/' || (e->>'motivo') from pg_temp.estado() e), 'inactivo/administracion',
  'forzado inactivo -> inactivo por administración');
select is((select (e->>'moroso')::boolean from pg_temp.estado() e), true, 'moroso se conserva para apps viejas');
reset role;

-- Sin ajuste y con cuota vencida: inactivo por adeudo.
update public.domicilios set acceso_forzado = null where id = current_setting('t.a1')::bigint;
update public.cuotas set estatus_id = 3 where domicilio_id = current_setting('t.a1')::bigint;
select tests.autenticar_como('3300001061@auth.internal');
select is((select e->>'acceso' || '/' || coalesce(e->>'motivo', '-') from pg_temp.estado() e),
  case when private.es_moroso(current_setting('t.a1')::bigint) then 'inactivo/adeudo' else 'activo/-' end,
  'sin ajuste: sigue la morosidad (adeudo)');
reset role;

select * from finish();
rollback;
