-- Conceptos de recargo desde la consola: el super admin los ve, crea y edita en cualquier
-- fraccionamiento (para elegir el recargo en las reglas de cobro). Antes solo el administrador.

drop policy conceptos_recargo_select on public.conceptos_recargo;
create policy conceptos_recargo_select on public.conceptos_recargo
  for select to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[])))
  );

drop policy conceptos_recargo_insert on public.conceptos_recargo;
create policy conceptos_recargo_insert on public.conceptos_recargo
  for insert to authenticated
  with check (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

drop policy conceptos_recargo_update on public.conceptos_recargo;
create policy conceptos_recargo_update on public.conceptos_recargo
  for update to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  )
  with check (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

drop policy conceptos_recargo_delete on public.conceptos_recargo;
create policy conceptos_recargo_delete on public.conceptos_recargo
  for delete to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );
