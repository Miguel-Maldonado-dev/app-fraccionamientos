-- Borrado de teléfonos de acceso en access-core:
-- 1) tarea_sincronizacion_valida acepta una tarea 'telefono' sin entidad_id (un `borrar` encolado
--    después de borrar la fila local, con el telefono_id en la carga; el domicilio sigue validándose).
-- 2) eliminar_domicilio encola `telefono borrar` por cada teléfono sincronizado del domicilio antes del
--    `domicilio borrar` (borrar el titular es lógico y no libera sus números).
create or replace function private.tarea_sincronizacion_valida(
  p_fraccionamiento_id bigint,
  p_domicilio_id bigint,
  p_entidad text,
  p_entidad_id bigint
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (p_domicilio_id is null or exists (
      select 1 from public.domicilios d
      where d.id = p_domicilio_id and d.fraccionamiento_id = p_fraccionamiento_id))
    and case p_entidad
      when 'domicilio' then p_entidad_id is null or p_entidad_id = p_domicilio_id
      when 'tarjeta' then exists (
        select 1 from public.tarjetas_acceso t
        where t.id = p_entidad_id
          and t.fraccionamiento_id = p_fraccionamiento_id
          and (p_domicilio_id is null or t.domicilio_id = p_domicilio_id))
      when 'telefono' then (p_entidad_id is null and p_domicilio_id is not null) or exists (
        select 1 from public.telefonos_acceso t
        where t.id = p_entidad_id
          and t.fraccionamiento_id = p_fraccionamiento_id
          and (p_domicilio_id is null or t.domicilio_id = p_domicilio_id))
      when 'control' then exists (
        select 1 from public.controles_acceso c
        where c.id = p_entidad_id
          and c.fraccionamiento_id = p_fraccionamiento_id
          and (p_domicilio_id is null or c.domicilio_id = p_domicilio_id))
      when 'pin' then p_entidad_id is null
      else false
    end;
$$;

create or replace function public.eliminar_domicilio(p_domicilio_id bigint, p_fraccionamiento_id bigint default null)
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
  if v_instalacion is not null then
    -- Los números se liberan primero: el `domicilio borrar` va un instante después en la cola.
    insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion, carga, created_at)
    select v_dom.fraccionamiento_id, v_dom.id, 'telefono', t.id, 'borrar',
           jsonb_build_object('telefono_id', t.telefono_id), now()
    from public.telefonos_acceso t
    where t.domicilio_id = p_domicilio_id and t.telefono_id is not null;
    if found then v_encolada := true; end if;

    if v_dom.titular_id is not null then
      insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion, carga, created_at)
      values (v_dom.fraccionamiento_id, v_dom.id, 'domicilio', v_dom.id, 'borrar',
              jsonb_build_object('titular_id', v_dom.titular_id), now() + interval '1 millisecond');
      v_encolada := true;
    end if;
  end if;

  delete from public.domicilios where id = p_domicilio_id;
  return v_encolada;
end;
$$;
