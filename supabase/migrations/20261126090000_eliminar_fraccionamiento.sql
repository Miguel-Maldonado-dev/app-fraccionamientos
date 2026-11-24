-- Eliminar un fraccionamiento completo (fin de contrato). Solo super admin y solo si está inactivo.
-- Borra en orden, en una transacción, todo lo ligado al fraccionamiento. No toca access-core.
-- Devuelve los usuarios (personal y residentes) que tenía, para que la app borre de Auth a quienes
-- ya no pertenezcan a ningún otro fraccionamiento.
-- 42501: sin permiso. P0002: no existe. P0001: sigue activo.

create function public.resumen_eliminar_fraccionamiento(p_fraccionamiento_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f public.fraccionamientos%rowtype;
begin
  if not (select private.es_super_admin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select * into v_f from public.fraccionamientos where id = p_fraccionamiento_id;
  if not found then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'nombre', v_f.nombre,
    'activo', v_f.activo,
    'domicilios', (select count(*) from public.domicilios where fraccionamiento_id = p_fraccionamiento_id),
    'residentes', (select count(*) from public.residentes where fraccionamiento_id = p_fraccionamiento_id),
    'tarjetas', (select count(*) from public.tarjetas_acceso where fraccionamiento_id = p_fraccionamiento_id),
    'controles', (select count(*) from public.controles_acceso where fraccionamiento_id = p_fraccionamiento_id),
    'cuotas', (select count(*) from public.cuotas where fraccionamiento_id = p_fraccionamiento_id),
    'pagos', (select count(*) from public.pagos where fraccionamiento_id = p_fraccionamiento_id),
    'movimientos', (select count(*) from public.movimientos_financieros where fraccionamiento_id = p_fraccionamiento_id),
    'cuentas', (
      select count(distinct u) from (
        select id as u from public.perfiles where fraccionamiento_id = p_fraccionamiento_id
        union
        select user_id from public.residentes where fraccionamiento_id = p_fraccionamiento_id and user_id is not null
      ) x
    )
  );
end;
$$;

create function public.eliminar_fraccionamiento(p_fraccionamiento_id bigint)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_activo boolean;
  v_usuarios uuid[];
begin
  if not (select private.es_super_admin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select activo into v_activo from public.fraccionamientos where id = p_fraccionamiento_id for update;
  if not found then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;
  if v_activo then
    raise exception 'Desactiva el fraccionamiento antes de eliminarlo.' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(distinct u), '{}') into v_usuarios from (
    select id as u from public.perfiles where fraccionamiento_id = p_fraccionamiento_id
    union
    select user_id from public.residentes where fraccionamiento_id = p_fraccionamiento_id and user_id is not null
  ) x;

  -- Primero lo que bloquea (FK sin cascada): movimientos y pagos.
  delete from public.movimientos_financieros where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.pagos where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.sincronizaciones_acceso where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.telefonos_acceso where fraccionamiento_id = p_fraccionamiento_id;
  -- Domicilios: en cascada residentes, accesos, PIN, cuotas (con recargos, descuentos, cancelaciones).
  delete from public.domicilios where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.cuotas where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.domicilio_concepto where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.concepto_pago_acceso where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.conceptos_descuento where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.conceptos_recargo where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.conceptos_pago where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.fraccionamiento_medios where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.fraccionamiento_botones where fraccionamiento_id = p_fraccionamiento_id;
  delete from public.perfiles where fraccionamiento_id = p_fraccionamiento_id;
  -- El resto (reglas, botones de la app, aperturas, leases, cancelaciones) cae en cascada.
  delete from public.fraccionamientos where id = p_fraccionamiento_id;

  return v_usuarios;
end;
$$;

revoke execute on function public.resumen_eliminar_fraccionamiento(bigint) from public, anon;
grant execute on function public.resumen_eliminar_fraccionamiento(bigint) to authenticated, service_role;
revoke execute on function public.eliminar_fraccionamiento(bigint) from public, anon;
grant execute on function public.eliminar_fraccionamiento(bigint) to authenticated, service_role;
