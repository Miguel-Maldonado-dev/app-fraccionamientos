-- Usuarios de la plataforma (consola): 'super_admin' y 'soporte', sin fraccionamiento.
-- es_super_admin() pasa a significar "usuario de plataforma" (super admin o soporte), así todas las
-- políticas y funciones existentes incluyen a soporte. es_super_admin_estricto() es solo el super
-- admin: único que crea, edita o desactiva usuarios de la consola.

alter table public.perfiles drop constraint perfiles_rol_fraccionamiento_check;
alter table public.perfiles add constraint perfiles_rol_fraccionamiento_check
  check ((rol in ('super_admin', 'soporte')) = (fraccionamiento_id is null));

create or replace function private.rol_actual()
returns public.rol_usuario
language sql
stable
security definer
set search_path = ''
as $$
  select p.rol
  from public.perfiles p
  left join public.fraccionamientos f on f.id = p.fraccionamiento_id
  where p.id = (select auth.uid())
    and p.activo
    and (p.rol in ('super_admin', 'soporte') or f.activo);
$$;

create or replace function private.es_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.rol_actual()) in ('super_admin', 'soporte'), false);
$$;

create function private.es_super_admin_estricto()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select private.rol_actual()) = 'super_admin', false);
$$;

revoke execute on function private.es_super_admin_estricto() from public, anon;
grant execute on function private.es_super_admin_estricto() to authenticated, service_role;

-- Perfiles: los usuarios de plataforma administran los de fraccionamiento; los de consola
-- (fraccionamiento_id nulo) solo el super admin, y nunca se desactiva a sí mismo.
drop policy perfiles_insert on public.perfiles;
create policy perfiles_insert on public.perfiles
  for insert to authenticated
  with check (
    ((select private.es_super_admin()) and fraccionamiento_id is not null)
    or ((select private.es_super_admin_estricto()) and fraccionamiento_id is null)
    or (
      (select private.tiene_rol(array['administrador']::public.rol_usuario[]))
      and fraccionamiento_id = (select private.fraccionamiento_actual())
      and rol not in ('super_admin', 'soporte')
    )
  );

drop policy perfiles_update on public.perfiles;
create policy perfiles_update on public.perfiles
  for update to authenticated
  using (
    ((select private.es_super_admin()) and fraccionamiento_id is not null)
    or ((select private.es_super_admin_estricto()) and fraccionamiento_id is null)
    or (
      (select private.tiene_rol(array['administrador']::public.rol_usuario[]))
      and fraccionamiento_id = (select private.fraccionamiento_actual())
      and rol not in ('super_admin', 'soporte')
    )
  )
  with check (
    ((select private.es_super_admin()) and fraccionamiento_id is not null)
    or (
      (select private.es_super_admin_estricto()) and fraccionamiento_id is null
      and (id <> (select auth.uid()) or (activo and rol = 'super_admin'))
    )
    or (
      (select private.tiene_rol(array['administrador']::public.rol_usuario[]))
      and fraccionamiento_id = (select private.fraccionamiento_actual())
      and rol not in ('super_admin', 'soporte')
    )
  );

drop policy perfiles_delete on public.perfiles;
create policy perfiles_delete on public.perfiles
  for delete to authenticated
  using (
    ((select private.es_super_admin()) and fraccionamiento_id is not null)
    or ((select private.es_super_admin_estricto()) and fraccionamiento_id is null and id <> (select auth.uid()))
  );
