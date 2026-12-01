begin;
-- Rol vigilancia (spec 2026-11-30 §4.1): con su sesión no lee filas de tablas financieras,
-- de medios de acceso ni de residentes, ni de las vistas que se apoyan en ellas.
-- 12 tablas + 8 vistas vacías para vigilancia.a + 4 controles positivos (admin, tesorero, comite)
select plan(24);

select tests.crear_escenario();
select tests.crear_datos_negocio();

create temp table bloqueadas (nombre text) on commit drop;
insert into bloqueadas values
  ('cuotas'), ('pagos'), ('movimientos_financieros'), ('recargo_cuota'), ('descuento_cuota'),
  ('tarjetas_acceso'), ('controles_acceso'), ('pines_acceso'), ('telefonos_acceso'),
  ('residentes'), ('pagos_en_linea'), ('conceptos_pago'),
  ('cuotas_info'), ('pagos_info'), ('movimientos_info'), ('residentes_info'),
  ('domicilio_concepto_info'), ('reporte_pagos_detalle'), ('reporte_pagos_en_linea');
grant select on bloqueadas to authenticated;

select tests.autenticar_como('vigilancia.a@test.local');
select is_empty(format('select * from public.%I', b.nombre), 'vigilancia.a: ' || b.nombre || ' sin filas')
from bloqueadas b order by b.nombre;
-- resumen_financiero_completo agrega: siempre una fila, sin montos para vigilancia.
select is((select total_ingresos from public.resumen_financiero_completo), null::numeric,
  'vigilancia.a: resumen_financiero_completo sin montos');
reset role;

-- Los demás roles conservan su lectura.
select tests.autenticar_como('admin.a@test.local');
select isnt_empty($$select * from public.residentes$$, 'admin.a lee residentes');
select isnt_empty($$select * from public.tarjetas_acceso$$, 'admin.a lee tarjetas_acceso');
reset role;
select tests.autenticar_como('tesorero.a@test.local');
select isnt_empty($$select * from public.cuotas$$, 'tesorero.a lee cuotas');
reset role;
select tests.autenticar_como('comite.a@test.local');
select isnt_empty($$select * from public.telefonos_acceso$$, 'comite.a lee telefonos_acceso');
reset role;

select * from finish();
rollback;
