-- eliminar_domicilio devuelve si encoló la tarea "borrar titular" (para disparar la sincronización) y
-- acepta el fraccionamiento esperado (consola): si el domicilio es de otro, P0002 como si no existiera.

drop function public.eliminar_domicilio(bigint);

create function public.eliminar_domicilio(p_domicilio_id bigint, p_fraccionamiento_id bigint default null)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dom record;
  v_instalacion uuid;
  v_encolada boolean := false;
begin
  select d.id, d.fraccionamiento_id, d.titular_id into v_dom
  from public.domicilios d
  where d.id = p_domicilio_id
    and (p_fraccionamiento_id is null or d.fraccionamiento_id = p_fraccionamiento_id)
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
    v_encolada := true;
  end if;

  delete from public.domicilios where id = p_domicilio_id;
  return v_encolada;
end;
$$;

revoke execute on function public.eliminar_domicilio(bigint, bigint) from public, anon;
grant execute on function public.eliminar_domicilio(bigint, bigint) to authenticated, service_role;
