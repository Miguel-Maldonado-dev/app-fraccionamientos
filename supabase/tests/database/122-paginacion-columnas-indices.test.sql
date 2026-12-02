begin;
-- Revisión final de paginación (migración 20261207090500): las RPC con columnas explícitas
-- devuelven exactamente las columnas de su vista + orden, y existen los índices por periodo.
select plan(7);

create function pg_temp.cols_fn(p regprocedure) returns text[] language sql as $$
  select array_agg(n || ' ' || format_type(t, null) order by o)
  from pg_proc pr,
       unnest(pr.proargnames, pr.proallargtypes::oid[], pr.proargmodes::text[]) with ordinality as a(n, t, m, o)
  where pr.oid = p and m = 't'
$$;
create function pg_temp.cols_vista(v regclass) returns text[] language sql as $$
  select array_agg(attname || ' ' || format_type(atttypid, null) order by attnum) || array['orden bigint']
  from pg_attribute where attrelid = v and attnum > 0 and not attisdropped
$$;

select is(pg_temp.cols_fn('public.buscar_cuotas_periodo(integer, integer, text, text)'),
  pg_temp.cols_vista('public.cuotas_info'), 'buscar_cuotas_periodo = columnas de cuotas_info + orden');
select is(pg_temp.cols_fn('public.buscar_domicilios(text, text, text, text)'),
  pg_temp.cols_vista('public.domicilios_info'), 'buscar_domicilios = columnas de domicilios_info + orden');
select ok(not exists (select 1 from pg_proc where proname in ('buscar_cuotas_periodo', 'buscar_domicilios')
  and pg_get_functiondef(oid) ~ '\m[cd]\.\*'), 'sin select vista.* en las RPC con columnas fijas');

select has_index('public', 'movimientos_financieros', 'movimientos_financieros_fracc_fecha_idx',
  array['fraccionamiento_id', 'fecha_movimiento'], 'índice movimientos por fecha');
select has_index('public', 'pagos', 'pagos_fracc_fecha_pago_idx',
  array['fraccionamiento_id', 'fecha_pago'], 'índice pagos por fecha');
select has_index('public', 'cuotas', 'cuotas_fracc_anio_mes_idx',
  array['fraccionamiento_id', 'anio', 'mes'], 'índice cuotas por periodo');
select ok(pg_get_functiondef('public.buscar_movimientos(text, integer, integer, bigint)'::regprocedure)
  ~ 'make_date', 'buscar_movimientos filtra por rango de fechas');

select * from finish();
rollback;
