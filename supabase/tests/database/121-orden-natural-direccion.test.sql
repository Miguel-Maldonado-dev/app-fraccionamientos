begin;
-- Orden natural por dirección (migración 20261207090300) en las RPC buscar_*, estable por id.
select plan(5);

select tests.crear_escenario();
select tests.crear_datos_negocio();

with d as (
  insert into public.domicilios (fraccionamiento_id, direccion, fecha_alta, created_by)
  select tests.fid('fracc-a'), x, date '2026-01-01', tests.uid('admin.a@test.local')
  from unnest(array['Casa 10', 'Casa 2', 'Casa 1']) x
  returning id, direccion
), r as (
  insert into public.residentes (fraccionamiento_id, nombre, domicilio_id, es_principal)
  select tests.fid('fracc-a'), 'Ord ' || d.direccion, d.id, true from d returning domicilio_id
)
insert into public.cuotas (fraccionamiento_id, domicilio_id, anio, mes, fecha_vencimiento, estatus_id, concepto_id, importe)
select tests.fid('fracc-a'), r.domicilio_id, 2030, 5, date '2030-05-10', 1,
       (select id from public.conceptos_pago where fraccionamiento_id = tests.fid('fracc-a') and nombre = 'Mensual A'), 100
from r;
insert into public.residentes (fraccionamiento_id, nombre, domicilio_id, es_principal)
select tests.fid('fracc-a'), 'Ord Casa 2 bis', id, false from public.domicilios where direccion = 'Casa 2';

select tests.autenticar_como('tesorero.a@test.local');
select is((select array_agg(direccion order by orden) from public.buscar_domicilios(p_q => 'casa')),
  array['Casa 1', 'Casa 2', 'Casa 10'], 'domicilios en orden natural');
select is((select array_agg(direccion order by orden) from public.buscar_cuotas_periodo(2030, 5)),
  array['Casa 1', 'Casa 2', 'Casa 10'], 'cuotas en orden natural');
select is((select array_agg(nombre order by orden) from public.buscar_residentes(p_q => 'ord casa')),
  array['Ord Casa 1', 'Ord Casa 2', 'Ord Casa 2 bis', 'Ord Casa 10'], 'residentes en orden natural, desempate por id');
select is((select array_agg(direccion order by orden) from (select direccion, orden from public.buscar_domicilios(p_q => 'casa') order by orden limit 2 offset 1) x),
  array['Casa 2', 'Casa 10'], 'la paginación (limit/offset) conserva el orden');
select is((select array_agg(orden order by orden) from public.buscar_domicilios(p_q => 'casa')),
  array[1, 2, 3]::bigint[], 'orden es consecutivo desde 1 dentro del filtro');
reset role;

select * from finish();
rollback;
