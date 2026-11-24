begin;
select plan(9);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Super admin: inserta y edita en cualquier fraccionamiento.
select isnt(
  tests.probar('super@test.local', format(
    'insert into public.conceptos_pago (fraccionamiento_id, nombre, importe, tipo_pago_id)
     values (%s, ''Nuevo'', 100, 1) returning id', tests.fid('fracc-b'))),
  '42501', 'super admin inserta tipo de cuota en B');
select is(
  tests.probar('super@test.local', format(
    'update public.conceptos_pago set importe = 600 where fraccionamiento_id = %s', tests.fid('fracc-a'))),
  '1', 'super admin edita tipo de cuota en A');
select isnt(
  tests.probar('super@test.local',
    'insert into public.concepto_pago_acceso (fraccionamiento_id, concepto_pago_id, medios)
     values ($1, (select id from public.conceptos_pago where nombre = ''Nuevo B''), ''{tarjeta}'') returning concepto_pago_id',
    format('insert into public.conceptos_pago (fraccionamiento_id, nombre, importe, tipo_pago_id)
            values (%s, ''Nuevo B'', 100, 1) returning fraccionamiento_id', tests.fid('fracc-b'))),
  '42501', 'super admin inserta medios del tipo de cuota en B');
select is(
  tests.probar('super@test.local', format(
    'update public.concepto_pago_acceso set medios = ''{tarjeta}'' where fraccionamiento_id = %s', tests.fid('fracc-b'))),
  '1', 'super admin edita medios en B');

-- Administrador: solo su fraccionamiento.
select is(
  tests.probar('admin.a@test.local', format(
    'update public.conceptos_pago set importe = 600 where fraccionamiento_id = %s', tests.fid('fracc-a'))),
  '1', 'administrador edita tipo de cuota propio');
select is(
  tests.probar('admin.a@test.local', format(
    'update public.conceptos_pago set importe = 600 where fraccionamiento_id = %s', tests.fid('fracc-b'))),
  '0', 'administrador no edita tipo de cuota ajeno');
select is(
  tests.probar('admin.a@test.local', format(
    'insert into public.conceptos_pago (fraccionamiento_id, nombre, importe, tipo_pago_id)
     values (%s, ''Ajeno'', 100, 1)', tests.fid('fracc-b'))),
  '42501', 'administrador no inserta en otro fraccionamiento');

-- Tesorero: sin escritura.
select is(
  tests.probar('tesorero.a@test.local', format(
    'insert into public.conceptos_pago (fraccionamiento_id, nombre, importe, tipo_pago_id)
     values (%s, ''Tes'', 100, 1)', tests.fid('fracc-a'))),
  '42501', 'tesorero no inserta tipo de cuota');
select is(
  tests.probar('tesorero.a@test.local', format(
    'update public.concepto_pago_acceso set medios = ''{tarjeta}'' where fraccionamiento_id = %s', tests.fid('fracc-a'))),
  '0', 'tesorero no edita medios');

select * from finish();
rollback;
