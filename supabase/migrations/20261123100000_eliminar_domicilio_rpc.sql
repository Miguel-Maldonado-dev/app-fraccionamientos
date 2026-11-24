-- Eliminar domicilio de forma atómica: encolar "borrar titular" y borrar el domicilio en la misma
-- transacción (si el borrado falla, no queda la tarea encolada).
-- 42501: sin permiso (otro fraccionamiento, otro rol). P0002: no existe. P0001: tiene pagos.

create function public.eliminar_domicilio(p_domicilio_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dom record;
  v_instalacion uuid;
begin
  select d.id, d.fraccionamiento_id, d.titular_id into v_dom
  from public.domicilios d
  where d.id = p_domicilio_id
  for update;
  if not found then
    raise exception 'domicilio no encontrado' using errcode = 'P0002';
  end if;

  if not ((select private.es_super_admin())
          or (v_dom.fraccionamiento_id = (select private.fraccionamiento_actual())
              and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  if exists (select 1 from public.pagos g where g.domicilio_id = p_domicilio_id) then
    raise exception 'Este domicilio tiene pagos registrados y no se puede eliminar.' using errcode = 'P0001';
  end if;

  select f.instalacion_id into v_instalacion from public.fraccionamientos f where f.id = v_dom.fraccionamiento_id;
  if v_dom.titular_id is not null and v_instalacion is not null then
    insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion, carga)
    values (v_dom.fraccionamiento_id, v_dom.id, 'domicilio', v_dom.id, 'borrar',
            jsonb_build_object('titular_id', v_dom.titular_id));
  end if;

  delete from public.domicilios where id = p_domicilio_id;
end;
$$;

revoke execute on function public.eliminar_domicilio(bigint) from public, anon;
grant execute on function public.eliminar_domicilio(bigint) to authenticated, service_role;
