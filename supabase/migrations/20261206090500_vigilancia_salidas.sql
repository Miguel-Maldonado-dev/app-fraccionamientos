-- Rol vigilancia: salidas que vigilancia abre desde caseta, configuradas aparte de los botones de la app.
create table public.vigilancia_salidas (
  id bigint generated always as identity primary key,
  fraccionamiento_id bigint not null references public.fraccionamientos (id) on delete cascade,
  salida_id text not null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 40),
  orden int not null default 0,
  created_at timestamptz not null default now(),
  unique (fraccionamiento_id, salida_id)
);

alter table public.vigilancia_salidas enable row level security;

create policy vigilancia_salidas_select on public.vigilancia_salidas
  for select to authenticated
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['vigilancia', 'administrador']::public.rol_usuario[]))
    )
  );

create policy vigilancia_salidas_insert on public.vigilancia_salidas
  for insert to authenticated with check ((select private.es_super_admin()));
create policy vigilancia_salidas_update on public.vigilancia_salidas
  for update to authenticated
  using ((select private.es_super_admin())) with check ((select private.es_super_admin()));
create policy vigilancia_salidas_delete on public.vigilancia_salidas
  for delete to authenticated using ((select private.es_super_admin()));

revoke all on public.vigilancia_salidas from anon;
grant select, insert, update, delete on public.vigilancia_salidas to authenticated;
grant all on public.vigilancia_salidas to service_role;

-- Qué salida se abrió (aperturas de vigilancia; boton_id queda null).
alter table public.aperturas_remotas
  add column salida_id text,
  add column salida_nombre text;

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

  -- Las salidas de vigilancia también son de la instalación.
  delete from public.vigilancia_salidas where fraccionamiento_id = p_fraccionamiento_id;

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
