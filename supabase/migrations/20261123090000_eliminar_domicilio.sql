-- Eliminar domicilio (spec 2026-11-22-eliminar-domicilio-design).
-- El super admin vuelve a poder borrar domicilios (consola). La FK de pagos (sin cascada) impide
-- borrar uno con pagos; lo demás se borra en cascada.

drop policy domicilios_delete on public.domicilios;
create policy domicilios_delete on public.domicilios
  for delete to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

-- Resumen de lo que se borraría. security definer porque el super admin no lee cuotas ni pagos.
-- Sin fila si el domicilio no existe o el usuario no puede borrarlo.
create function public.resumen_eliminar_domicilio(p_domicilio_id bigint)
returns table (residentes int, cuotas int, tarjetas int, controles int, pin boolean, pagos boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::int from public.residentes r where r.domicilio_id = d.id),
    (select count(*)::int from public.cuotas c where c.domicilio_id = d.id),
    (select count(*)::int from public.tarjetas_acceso t where t.domicilio_id = d.id),
    (select count(*)::int from public.controles_acceso k where k.domicilio_id = d.id),
    exists (select 1 from public.pines_acceso p where p.domicilio_id = d.id),
    exists (select 1 from public.pagos g where g.domicilio_id = d.id)
  from public.domicilios d
  where d.id = p_domicilio_id
    and ((select private.es_super_admin())
         or (d.fraccionamiento_id = (select private.fraccionamiento_actual())
             and (select private.tiene_rol(array['administrador']::public.rol_usuario[]))));
$$;

revoke execute on function public.resumen_eliminar_domicilio(bigint) from public, anon;
grant execute on function public.resumen_eliminar_domicilio(bigint) to authenticated, service_role;
