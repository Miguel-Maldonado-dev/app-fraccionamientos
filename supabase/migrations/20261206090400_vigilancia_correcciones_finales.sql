-- Rol vigilancia: correcciones de la revisión final (spec 2026-11-30).
-- 1. desvincular_instalacion también olvida el titular y el perfil de vigilancia (son de la instalación).
-- 2. Vigilancia deja de leer reglas_cobro, los perfiles ajenos y la tabla domicilios (y con ella la vista
--    security_invoker domicilios_info). Su UI usa la RPC security definer domicilios_vigilancia. El resto
--    de los roles conserva exactamente su acceso.
-- 3. private.mascara_telefono solo la usa la RPC security definer (como owner): sin execute para clientes.

create or replace function public.desvincular_instalacion(p_fraccionamiento_id bigint)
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

  -- El titular y el perfil de vigilancia también son de la instalación.
  update public.fraccionamientos
  set instalacion_id = null,
      instalacion_nombre = null,
      titular_vigilancia_id = null,
      perfil_vigilancia_id = null
  where id = p_fraccionamiento_id;
end;
$$;

revoke execute on function public.desvincular_instalacion(bigint) from public, anon;
grant execute on function public.desvincular_instalacion(bigint) to authenticated, service_role;

-- Reglas de cobro: todos los roles del fraccionamiento menos vigilancia.
alter policy reglas_cobro_select on public.reglas_cobro
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and not (select private.tiene_rol(array['vigilancia']::public.rol_usuario[]))
    )
  );

-- Perfiles: vigilancia solo ve el propio (el shell solo lee ese).
alter policy perfiles_select on public.perfiles
  using (
    id = (select auth.uid())
    or (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and not (select private.tiene_rol(array['vigilancia']::public.rol_usuario[]))
    )
  );

-- Domicilios (y domicilios_info): vigilancia sale de la lista.
alter policy domicilios_select on public.domicilios
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[])))
  );

revoke execute on function private.mascara_telefono(text) from public, anon, authenticated;
