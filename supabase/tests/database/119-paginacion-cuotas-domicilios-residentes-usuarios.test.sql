begin;
-- Paginación de Cuotas del periodo, Domicilios, Residentes y Usuarios (migración 20261207090100):
-- búsqueda sin acentos, filtros y métricas en SQL que coinciden con las vistas y respetan la RLS.
select plan(27);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- A: un segundo domicilio sin tipo de cuota, con residente principal acentuado y una cuota vencida.
with d as (
  insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  values (tests.fid('fracc-a'), 'Calle Ñandú 7', date '2026-01-01', tests.uid('admin.a@test.local'))
  returning id
), r as (
  insert into public.residentes (fraccionamiento_id, nombre, telefono, domicilio_id, es_principal)
  select tests.fid('fracc-a'), 'José Pérez', '5559876543', d.id, true from d
  returning domicilio_id
)
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
select tests.fid('fracc-a'), r.domicilio_id, 2026, 1, date '2026-01-10', 3,
       (select id from public.conceptos_pago where fraccionamiento_id = tests.fid('fracc-a') and nombre = 'Mensual A'), 300
from r;

-- Tesorero A ------------------------------------------------------------------------
select tests.autenticar_como('tesorero.a@test.local');

select is((select count(*) from public.buscar_domicilios()), (select count(*) from public.domicilios_info),
  'buscar_domicilios sin filtros = domicilios_info (solo A)');
select is((select array_agg(direccion order by direccion) from public.buscar_domicilios(p_q => 'NANDU')),
  array['Calle Ñandú 7'], 'búsqueda de domicilio por dirección, sin acentos ni mayúsculas');
select is((select array_agg(direccion) from public.buscar_domicilios(p_q => 'jose perez')),
  array['Calle Ñandú 7'], 'búsqueda de domicilio por residente principal');
select is((select array_agg(direccion) from public.buscar_domicilios(p_tipo_cuota => '__sin_tipo__')),
  array['Calle Ñandú 7'], 'filtro Sin asignar');
select is((select array_agg(direccion) from public.buscar_domicilios(p_tipo_cuota => 'Mensual A')),
  array['Calle A 1'], 'filtro por tipo de cuota');
select is((select array_agg(direccion) from public.buscar_domicilios(p_estatus => 'Moroso')),
  array['Calle Ñandú 7'], 'filtro por estatus Moroso');
select is((select array_agg(direccion) from public.buscar_domicilios(p_acceso => 'manual')), null,
  'filtro de ajuste manual sin coincidencias');
select is((select row(total, al_corriente, morosos)::text from public.resumen_domicilios()),
  (select row(count(*), count(*) filter (where estatus = 'Al corriente'), count(*) filter (where estatus = 'Moroso'))::text
     from public.domicilios_info),
  'resumen_domicilios = conteos de domicilios_info');
select is((select row(total, al_corriente, morosos)::text from public.resumen_domicilios(p_q => 'ñandu')),
  row(1::bigint, 0::bigint, 1::bigint)::text, 'resumen_domicilios con búsqueda');

select is((select count(*) from public.buscar_cuotas_periodo(2026, 1)),
  (select count(*) from public.cuotas_info where anio = 2026 and mes = 1), 'buscar_cuotas_periodo = cuotas_info del periodo');
select is((select row(total, importe)::text from public.resumen_cuotas_periodo(2026, 1)),
  (select row(count(*), coalesce(sum(importe_cuota), 0))::text from public.cuotas_info where anio = 2026 and mes = 1),
  'resumen_cuotas_periodo: total e importe del periodo');
select is((select pendientes from public.resumen_cuotas_periodo(2026, 1)),
  (select count(*) from public.cuotas_info where anio = 2026 and mes = 1
     and coalesce(estatus_calculado, estatus) in ('Pendiente', 'En gracia', 'Vencido')),
  'resumen_cuotas_periodo: pendientes con el estatus visible');
select is((select array_agg(direccion) from public.buscar_cuotas_periodo(2026, 1, p_q => 'PEREZ')),
  array['Calle Ñandú 7'], 'búsqueda de cuotas por residente');
select is(
  (select array_agg(c.direccion) from public.buscar_cuotas_periodo(2026, 1,
     p_estatus => (select coalesce(estatus_calculado, estatus) from public.cuotas_info where direccion = 'Calle Ñandú 7'))
   c where c.direccion = 'Calle Ñandú 7'),
  array['Calle Ñandú 7'], 'filtro de cuotas por estatus visible');
select is((select count(*) from public.buscar_cuotas_periodo(2026, 2)), 0::bigint, 'otro periodo sin cuotas');

select is((select array_agg(nombre) from public.buscar_residentes(p_q => 'perez')), array['José Pérez'],
  'búsqueda de residentes por nombre, sin acentos');
select is((select array_agg(nombre) from public.buscar_residentes(p_q => 'nandu')), array['José Pérez'],
  'búsqueda de residentes por domicilio');
select is((select array_agg(nombre) from public.buscar_residentes(p_q => '9876')), array['José Pérez'],
  'búsqueda de residentes por teléfono');
select is((select array_agg(nombre) from public.buscar_residentes(
    p_domicilio_id => (select id from public.domicilios where direccion = 'Calle A 1'))),
  array['Residente A'], 'filtro de residentes por domicilio');
select is((select count(*) from public.buscar_residentes()), (select count(*) from public.residentes),
  'buscar_residentes sin filtros = residentes visibles');
reset role;

-- Administrador A: usuarios --------------------------------------------------------
select tests.autenticar_como('admin.a@test.local');
select is((select count(*) from public.buscar_usuarios(true)), (select count(*) from public.users_info where is_active),
  'buscar_usuarios activos = users_info activos');
select is((select array_agg(email) from public.buscar_usuarios(true, 'TESORERO.A')), array['tesorero.a@test.local'],
  'búsqueda de usuarios por email');
select is((select array_agg(email) from public.buscar_usuarios(false)), array['inactivo.a@test.local'],
  'buscar_usuarios inactivos');
reset role;

-- Aislamiento -------------------------------------------------------------------------
select tests.autenticar_como('admin.b@test.local');
select is((select row(total, al_corriente, morosos)::text from public.resumen_domicilios()),
  row(1::bigint, 1::bigint, 0::bigint)::text, 'admin.b solo cuenta los domicilios de B');
select is((select count(*) from public.buscar_residentes(p_q => 'perez')) + (select count(*) from public.buscar_usuarios(true, 'tesorero.a'))
  + (select count(*) from public.buscar_cuotas_periodo(2026, 1, p_q => 'perez')), 0::bigint,
  'admin.b no ve residentes, usuarios ni cuotas de A');
reset role;

select tests.autenticar_como('vigilancia.a@test.local');
select is((select count(*) from public.buscar_domicilios()) + (select count(*) from public.buscar_residentes()), 0::bigint,
  'vigilancia no lee domicilios ni residentes por estas RPC');
reset role;

set local role anon;
select throws_ok($$select * from public.buscar_domicilios()$$, '42501', null, 'anon sin acceso');
reset role;

select * from finish();
rollback;
