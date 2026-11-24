begin;
select plan(57);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Usuarios de consola: cobranza y soporte.
insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), 'cobranza@test.local', 'authenticated', 'authenticated'),
  (gen_random_uuid(), 'soporte@test.local', 'authenticated', 'authenticated');
-- Residente con cuenta de la app en un domicilio de A.
insert into auth.users (id, email, aud, role) values
  (gen_random_uuid(), '3300000901@auth.internal', 'authenticated', 'authenticated');
insert into public.cuentas_residente (user_id, telefono) values (tests.uid('3300000901@auth.internal'), '3300000901');
update public.residentes set user_id = tests.uid('3300000901@auth.internal')
  where id = (select min(id) from public.residentes where fraccionamiento_id = tests.fid('fracc-a'));
insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email, activo) values
  (tests.uid('cobranza@test.local'), null, 'cobranza', 'Cobranza', 'cobranza@test.local', true),
  (tests.uid('soporte@test.local'), null, 'soporte', 'Soporte', 'soporte@test.local', true);

select throws_ok(
  $$insert into public.perfiles (id, fraccionamiento_id, rol, nombre, email)
    values (gen_random_uuid(), 1, 'cobranza', 'X', 'x@test.local')$$,
  '23514', null, 'cobranza con fraccionamiento -> 23514');

-- Mensualidad: solo el super admin la cambia; cobranza solo la consulta; soporte y administrador nada.
select is(tests.probar('cobranza@test.local', 'select public.cobranza_actualizar_mensualidad($1, 1500)',
  $$select tests.fid('fracc-a')$$), '42501', 'cobranza no cambia la mensualidad');
select is(tests.probar('super@test.local', 'select public.cobranza_actualizar_mensualidad($1, 1500)',
  $$select tests.fid('fracc-a')$$), '', 'super admin cambia la mensualidad');
select is(tests.probar('soporte@test.local', 'select public.cobranza_actualizar_mensualidad($1, 1500)',
  $$select tests.fid('fracc-a')$$), '42501', 'soporte no usa la función de mensualidad');
select is(tests.probar('soporte@test.local', 'update public.fraccionamientos_mensualidad set mensualidad = 9'),
  '42501', 'soporte no cambia la mensualidad directo');
select is(tests.probar('cobranza@test.local', 'update public.fraccionamientos_mensualidad set mensualidad = 9'),
  '42501', 'ni cobranza escribe directo (solo por la función)');
select is(tests.probar('admin.a@test.local', 'select public.cobranza_actualizar_mensualidad($1, 1)',
  $$select tests.fid('fracc-a')$$), '42501', 'el administrador no usa la función de mensualidad');

-- Cobranza no entra en es_super_admin(): no ve fraccionamientos ni domicilios.
select is(tests.probar('cobranza@test.local', 'select count(*)::text from public.fraccionamientos'), '0',
  'cobranza no lee fraccionamientos');
select is(tests.probar('cobranza@test.local', 'select count(*)::text from public.domicilios'), '0',
  'cobranza no lee domicilios');
select is(tests.probar('cobranza@test.local', 'update public.fraccionamientos set nombre = ''x'' where id = $1',
  $$select tests.fid('fracc-a')$$), '0', 'cobranza no edita fraccionamientos');
select is(tests.probar('cobranza@test.local', 'select count(*)::text from public.perfiles'), '1',
  'cobranza solo ve su propio perfil');

-- Generar cuotas: solo activos con mensualidad > 0, sin repetir el mes.
-- Aísla la prueba de los datos de demo que pueda tener la base.
delete from public.fraccionamientos_mensualidad;
insert into public.fraccionamientos_mensualidad (fraccionamiento_id, mensualidad) values
  (tests.fid('fracc-a'), 1000),
  (tests.fid('fracc-b'), 0),
  (tests.fid('fracc-c'), 500); -- inactivo

-- Lectura de la mensualidad: solo super admin y cobranza.
select is(tests.probar('cobranza@test.local', 'select count(*)::text from public.fraccionamientos_mensualidad'), '3',
  'cobranza lee las mensualidades');
select is(tests.probar('super@test.local', 'select count(*)::text from public.fraccionamientos_mensualidad'), '3',
  'super admin lee las mensualidades');
select is(tests.probar('admin.a@test.local', 'select count(*)::text from public.fraccionamientos_mensualidad'), '0',
  'el administrador no lee su mensualidad');
select is(tests.probar('soporte@test.local', 'select count(*)::text from public.fraccionamientos_mensualidad'), '0',
  'soporte no lee las mensualidades');
select is(tests.probar('3300000901@auth.internal', 'select count(*)::text from public.fraccionamientos_mensualidad'), '0',
  'un residente no lee las mensualidades');
select is((select count(*)::int from information_schema.columns
  where table_schema = 'public' and table_name = 'fraccionamientos' and column_name = 'mensualidad'), 0,
  'fraccionamientos ya no expone la mensualidad');
select tests.autenticar_como('cobranza@test.local');
select is(public.cobranza_generar_cuotas(2020, 1), '{"creadas": 1, "omitidas": 0}'::jsonb, 'genera solo activos con mensualidad');
select is(public.cobranza_generar_cuotas(2020, 1), '{"creadas": 0, "omitidas": 1}'::jsonb, 'omite el mes existente');
reset role;
select is((select fecha_vencimiento from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')), '2020-01-05'::date,
  'por defecto vence el día 5');
select throws_ok(
  $$insert into public.cuotas_plataforma (fraccionamiento_id, anio, mes, importe, fecha_vencimiento)
    select fraccionamiento_id, anio, mes, 1, fecha_vencimiento from public.cuotas_plataforma
      where fraccionamiento_id = tests.fid('fracc-a') limit 1$$,
  '23505', null, 'una cuota por fraccionamiento y mes');

-- Estatus vencido calculado: la cuota de 2020 está pendiente y vencida.
select tests.autenticar_como('cobranza@test.local');
select is((select vencidas from public.cobranza_resumen(tests.fid('fracc-a'))), 1, 'cuota pendiente pasada = vencida');
reset role;

-- Permisos de lectura y escritura.
select is(tests.probar('soporte@test.local', 'select count(*)::text from public.cuotas_plataforma'), '0',
  'soporte no ve cuotas de la plataforma');
select is(tests.probar('admin.a@test.local', 'select count(*)::text from public.cuotas_plataforma'), '0',
  'el administrador no ve cuotas de la plataforma');
select is(tests.probar('soporte@test.local', 'select public.cobranza_generar_cuotas(2020, 2)'), '42501',
  'soporte no genera cuotas');
select is(tests.probar('tesorero.a@test.local', 'select public.cobranza_resumen()'), '42501',
  'otro rol no lee el resumen');
select is(tests.probar('cobranza@test.local', 'delete from public.cuotas_plataforma'), '42501',
  'sin escritura directa');

-- Pago: no se paga una cancelada; pagar marca pagado.
select tests.autenticar_como('cobranza@test.local');
select public.cobranza_cancelar_cuota((select id from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')), 'Cortesía');
select throws_ok(
  $$select public.cobranza_registrar_pago((select id from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')),
    '2020-01-05', 1, null)$$,
  'P0001', null, 'no se paga una cuota cancelada');
select public.cobranza_reactivar_cuota((select id from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')));
select throws_ok(
  $$select public.cobranza_registrar_pago((select id from public.cuotas_plataforma where anio = 2020 and mes = 1
    and fraccionamiento_id = tests.fid('fracc-a')), private.hoy_mx() + 1, 1, null)$$,
  '22023', 'La fecha de pago no puede ser futura', 'no se registra un pago con fecha futura');
select ok(public.cobranza_registrar_pago((select id from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')),
  '2020-01-05', 1, 'SPEI 123') > 0, 'cobranza registra el pago');
select is((select estatus from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')), 'pagado', 'la cuota queda pagada');
-- Cobranza no deshace un pago ya aplicado (solo el super admin).
select throws_ok(
  $$select public.cobranza_eliminar_pago((select p.id from public.pagos_plataforma p join public.cuotas_plataforma c on c.id = p.cuota_id
    where c.anio = 2020 and c.mes = 1 and c.fraccionamiento_id = tests.fid('fracc-a')))$$,
  '42501', null, 'cobranza no elimina pagos');
reset role;

select tests.autenticar_como('super@test.local');
select lives_ok(
  $$select public.cobranza_eliminar_pago((select p.id from public.pagos_plataforma p join public.cuotas_plataforma c on c.id = p.cuota_id
    where c.anio = 2020 and c.mes = 1 and c.fraccionamiento_id = tests.fid('fracc-a')))$$,
  'el super admin elimina el pago');
select is((select estatus from public.cuotas_plataforma where anio = 2020 and mes = 1 and fraccionamiento_id = tests.fid('fracc-a')),
  'pendiente', 'la cuota vuelve a pendiente');
reset role;

-- Cuota individual: siempre con la mensualidad.
select tests.autenticar_como('cobranza@test.local');
select ok(public.cobranza_crear_cuota(tests.fid('fracc-a'), 2021, 3) > 0, 'cobranza crea una cuota individual');
select is((select importe from public.cuotas_plataforma where fraccionamiento_id = tests.fid('fracc-a') and anio = 2021 and mes = 3),
  1000.00::numeric, 'con la mensualidad del fraccionamiento');
select throws_ok($$select public.cobranza_crear_cuota(tests.fid('fracc-a'), 2021, 3)$$,
  'P0001', 'Ya existe la cuota de ese mes', 'no duplica el mes');
select throws_ok($$select public.cobranza_crear_cuota(tests.fid('fracc-b'), 2021, 3)$$,
  '22023', 'El fraccionamiento no tiene mensualidad', 'sin mensualidad no se crea');
reset role;
select is(tests.probar('soporte@test.local', 'select public.cobranza_crear_cuota($1, 2021, 4)',
  $$select tests.fid('fracc-a')$$), '42501', 'soporte no crea cuotas');

-- Eliminar cuota cancelada: solo el super admin.
select set_config('t.c213', (select id::text from public.cuotas_plataforma
  where fraccionamiento_id = tests.fid('fracc-a') and anio = 2021 and mes = 3), false);
select is(tests.probar('super@test.local', 'select public.cobranza_eliminar_cuota($1)',
  $$select current_setting('t.c213')::bigint$$), 'P0001', 'no se elimina una cuota pendiente');
select tests.autenticar_como('cobranza@test.local');
select public.cobranza_cancelar_cuota(current_setting('t.c213')::bigint, 'Error de captura');
reset role;
select is(tests.probar('cobranza@test.local', 'select public.cobranza_eliminar_cuota($1)',
  $$select current_setting('t.c213')::bigint$$), '42501', 'cobranza no elimina cuotas');
select is(tests.probar('soporte@test.local', 'select public.cobranza_eliminar_cuota($1)',
  $$select current_setting('t.c213')::bigint$$), '42501', 'soporte no elimina cuotas');
select tests.autenticar_como('super@test.local');
select lives_ok(format('select public.cobranza_eliminar_cuota(%s)', current_setting('t.c213')), 'super admin elimina la cancelada');
select ok(public.cobranza_crear_cuota(tests.fid('fracc-a'), 2021, 3) > 0, 'y el mes se puede volver a crear');
reset role;

-- Pagos extra.
select tests.autenticar_como('cobranza@test.local');
select ok(public.cobranza_registrar_pago_extra(tests.fid('fracc-a'), 'Implementación', 5000, '2021-01-15', 1, null) > 0,
  'cobranza registra un pago extra');
select throws_ok($$select public.cobranza_registrar_pago_extra(tests.fid('fracc-a'), 'Implementación', 10,
  private.hoy_mx() + 1, 1, null)$$, '22023', 'La fecha de pago no puede ser futura', 'pago extra sin fecha futura');
select throws_ok($$select public.cobranza_registrar_pago_extra(tests.fid('fracc-a'), 'x', 10, '2021-01-15', 1, null)$$,
  '22023', 'El concepto debe tener entre 3 y 200 caracteres', 'concepto obligatorio');
reset role;
select set_config('t.extra', (select max(id)::text from public.pagos_extra_plataforma), false);
select is(tests.probar('super@test.local',
  format('select count(*)::text from public.pagos_extra_plataforma where fraccionamiento_id in (%s, %s, %s)',
    tests.fid('fracc-a'), tests.fid('fracc-b'), tests.fid('fracc-c'))), '1', 'super admin lee los pagos extra');
select is(tests.probar('soporte@test.local', 'select count(*)::text from public.pagos_extra_plataforma'), '0', 'soporte no los ve');
select is(tests.probar('admin.a@test.local', 'select count(*)::text from public.pagos_extra_plataforma'), '0', 'el administrador no los ve');
select is(tests.probar('soporte@test.local', 'select public.cobranza_registrar_pago_extra($1, ''Extra'', 1, ''2021-01-01'', 1, null)',
  $$select tests.fid('fracc-a')$$), '42501', 'soporte no registra pagos extra');
select is(tests.probar('cobranza@test.local', 'select public.cobranza_eliminar_pago_extra($1)',
  $$select current_setting('t.extra')::bigint$$), '42501', 'cobranza no elimina pagos extra');
select is(tests.probar('cobranza@test.local', 'delete from public.pagos_extra_plataforma'), '42501', 'sin escritura directa en pagos extra');
select is(tests.probar('super@test.local', 'select public.cobranza_eliminar_pago_extra($1)',
  $$select current_setting('t.extra')::bigint$$), '', 'super admin elimina pagos extra');

-- Día de vencimiento (por defecto 5; lo fija el super admin y lo usan las cuotas nuevas).
select tests.autenticar_como('super@test.local');
select public.cobranza_actualizar_mensualidad(tests.fid('fracc-b'), 800, 20::smallint);
select is((select dia_vencimiento from public.fraccionamientos_mensualidad where fraccionamiento_id = tests.fid('fracc-b')),
  20::smallint, 'el super admin fija el día de vencimiento');
select public.cobranza_crear_cuota(tests.fid('fracc-b'), 2022, 2);
select is((select fecha_vencimiento from public.cuotas_plataforma where fraccionamiento_id = tests.fid('fracc-b') and anio = 2022 and mes = 2),
  date '2022-02-20', 'la cuota nueva vence el día configurado');
select throws_ok($$select public.cobranza_actualizar_mensualidad(tests.fid('fracc-b'), 800, 29::smallint)$$,
  '22023', 'El día de vencimiento debe estar entre 1 y 28', 'día fuera de rango');
reset role;

select * from finish();
rollback;
