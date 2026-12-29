begin;
select plan(24);

select tests.crear_escenario();
select tests.crear_datos_negocio();

select has_column('public', 'domicilios', 'es_servicio', 'columna es_servicio');
select has_column('public', 'domicilios', 'perfil_servicio_id', 'columna perfil_servicio_id');
select has_column('public', 'domicilios', 'perfil_servicio_nombre', 'columna perfil_servicio_nombre');
select col_default_is('public', 'domicilios', 'es_servicio', 'false', 'es_servicio por omisión false');

-- Restricciones de la marca.
select throws_ok(format($$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio)
  values (%s, 'S sin perfil', date '2026-01-01', %L, true)$$, tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  '23514', null, 'servicio sin perfil falla');
select throws_ok(format($$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, perfil_servicio_id, perfil_servicio_nombre)
  values (%s, 'N con perfil', date '2026-01-01', %L, '00000000-0000-0000-0000-0000000000aa', 'X')$$, tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  '23514', null, 'normal con perfil falla');
select throws_ok(format($$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio, perfil_servicio_id)
  values (%s, 'S sin nombre', date '2026-01-01', %L, true, '00000000-0000-0000-0000-0000000000aa')$$, tests.fid('fracc-a'), tests.uid('admin.a@test.local')),
  '23514', null, 'servicio sin nombre de perfil falla');

insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio, perfil_servicio_id, perfil_servicio_nombre)
  values (tests.fid('fracc-a'), 'Servicio basura', date '2026-01-01', tests.uid('admin.a@test.local'), true,
          '00000000-0000-0000-0000-0000000000aa', 'Servicio');
select set_config('t.svc', (select id::text from public.domicilios where direccion = 'Servicio basura'), true);
select set_config('t.norm', (select id::text from public.domicilios where direccion = 'Calle A 1'), true);

select throws_ok(format($$update public.domicilios set es_servicio = false, perfil_servicio_id = null, perfil_servicio_nombre = null where id = %s$$, current_setting('t.svc')),
  'P0001', 'es_servicio no se puede cambiar', 'no se cambia es_servicio');
select throws_ok(format($$update public.domicilios set es_servicio = true, perfil_servicio_id = '00000000-0000-0000-0000-0000000000aa', perfil_servicio_nombre = 'S' where id = %s$$, current_setting('t.norm')),
  'P0001', 'es_servicio no se puede cambiar', 'normal no pasa a servicio');

-- Sin cobranza.
select throws_ok(format($$insert into public.domicilio_concepto (fraccionamiento_id, domicilio_id, concepto_id)
  values (%s, %s, (select id from public.conceptos_pago where fraccionamiento_id = %s limit 1))$$,
  tests.fid('fracc-a'), current_setting('t.svc'), tests.fid('fracc-a')), 'P0001', 'cuenta de servicio sin cobranza', 'sin domicilio_concepto');
select throws_ok(format($$insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
  values (%s, %s, 2026, 2, date '2026-02-10', 1, (select id from public.conceptos_pago where fraccionamiento_id = %s limit 1), 500)$$,
  tests.fid('fracc-a'), current_setting('t.svc'), tests.fid('fracc-a')), 'P0001', 'cuenta de servicio sin cobranza', 'sin cuotas');
select throws_ok(format($$insert into public.pagos (fraccionamiento_id, domicilio_id, fecha_pago, metodo_pago_id, user_id, importe)
  values (%s, %s, date '2026-02-01', 1, %L, 0)$$,
  tests.fid('fracc-a'), current_setting('t.svc'), tests.uid('tesorero.a@test.local')), 'P0001', 'cuenta de servicio sin cobranza', 'sin pagos');

-- Morosidad y perfil.
select is(private.es_moroso(current_setting('t.svc')::bigint), false, 'es_moroso false');
select is(private.moroso_efectivo(current_setting('t.svc')::bigint), false, 'moroso_efectivo false');
select is(public.perfil_deseado(current_setting('t.svc')::bigint), '00000000-0000-0000-0000-0000000000aa'::uuid, 'perfil_deseado = perfil de servicio');
update public.domicilios set acceso_forzado = 'inactivo' where id = current_setting('t.svc')::bigint;
select is(private.moroso_efectivo(current_setting('t.svc')::bigint), true, 'forzado inactivo: moroso_efectivo true (tarea 3)');
select is(public.perfil_deseado(current_setting('t.svc')::bigint), null, 'forzado inactivo sin perfil');
update public.domicilios set acceso_forzado = 'activo' where id = current_setting('t.svc')::bigint;
select is(public.perfil_deseado(current_setting('t.svc')::bigint), '00000000-0000-0000-0000-0000000000aa'::uuid, 'forzado activo usa perfil de servicio');

-- Medios.
select is(public.medios_domicilio(current_setting('t.svc')::bigint), '{tarjeta,telefono}'::public.medio_acceso[], 'servicio: medios del fraccionamiento');
select is(public.medios_domicilio(current_setting('t.norm')::bigint), '{tarjeta,telefono}'::public.medio_acceso[], 'normal: medios del tipo de cuota');
insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  values (tests.fid('fracc-a'), 'Sin cuota', date '2026-01-01', tests.uid('admin.a@test.local'));
select is(public.medios_domicilio((select id from public.domicilios where direccion = 'Sin cuota')), '{}'::public.medio_acceso[], 'sin tipo de cuota: vacío');

-- Permisos.
select is(tests.probar('admin.a@test.local', format($$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio, perfil_servicio_id, perfil_servicio_nombre)
  values (%s, 'Gas', date '2026-01-01', %L, true, '00000000-0000-0000-0000-0000000000bb', 'Gas')$$, tests.fid('fracc-a'), tests.uid('admin.a@test.local'))),
  '1', 'admin crea cuenta de servicio en su fraccionamiento');
select is(tests.probar('admin.a@test.local', format($$insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by, es_servicio, perfil_servicio_id, perfil_servicio_nombre)
  values (%s, 'Gas', date '2026-01-01', %L, true, '00000000-0000-0000-0000-0000000000bb', 'Gas')$$, tests.fid('fracc-b'), tests.uid('admin.a@test.local'))),
  '42501', 'admin no crea en otro fraccionamiento');

select is(tests.probar('admin.a@test.local', format($$update public.domicilios set perfil_servicio_id = '00000000-0000-0000-0000-0000000000cc', perfil_servicio_nombre = 'Otro' where id = %s$$, current_setting('t.svc'))),
  '1', 'admin cambia el perfil de la cuenta');

select * from finish();
rollback;
