-- Desvincular la instalación de access-core de un fraccionamiento.
-- Olvida, solo en esta base, los enlaces con access-core (titulares, permisos asignados, tarjetas,
-- controles, botones RF y salidas de la app) y cancela la cola sin terminar. NO toca access-core.
-- Al volver a vincular una instalación (la misma u otra), la app encola de nuevo la creación completa.
-- Los perfiles de los tipos de cuota se conservan: si la instalación nueva tiene otros, se reasignan a mano.

create function public.desvincular_instalacion(p_fraccionamiento_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.es_super_admin()) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  -- Mismo resguardo que cancelar_sincronizaciones: con un trabajador en curso, esperar.
  if exists (
    select 1 from public.sincronizacion_leases
    where fraccionamiento_id = p_fraccionamiento_id and hasta > now()
  ) then
    raise exception 'sincronización en curso' using errcode = 'P0001';
  end if;

  delete from public.sincronizaciones_acceso
  where fraccionamiento_id = p_fraccionamiento_id and estado <> 'ok';

  update public.domicilios
  set titular_id = null, perfil_asignado_id = null
  where fraccionamiento_id = p_fraccionamiento_id;

  update public.tarjetas_acceso set tarjeta_id = null where fraccionamiento_id = p_fraccionamiento_id;

  update public.controles_acceso c
  set control_id = null,
      botones = (
        select jsonb_agg(e.b - 'boton_id' || jsonb_build_object('boton_id', null) order by e.i)
        from jsonb_array_elements(c.botones) with ordinality as e(b, i)
      )
  where c.fraccionamiento_id = p_fraccionamiento_id;

  -- Salidas y paneles son de la instalación: con otra instalación no existen.
  delete from public.fraccionamiento_botones where fraccionamiento_id = p_fraccionamiento_id;
  update public.app_botones set salida_id = null, salida_nombre = null where fraccionamiento_id = p_fraccionamiento_id;

  update public.fraccionamientos
  set instalacion_id = null, instalacion_nombre = null
  where id = p_fraccionamiento_id;
end;
$$;

revoke execute on function public.desvincular_instalacion(bigint) from public, anon;
grant execute on function public.desvincular_instalacion(bigint) to authenticated, service_role;
