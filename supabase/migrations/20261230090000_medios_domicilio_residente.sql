-- medios_domicilio para residentes de la app.
--
-- El residente no puede leer fraccionamiento_medios (RLS solo para personal), así que con
-- security invoker una cuenta de servicio le devolvía '{}'. Pasa a security definer con su
-- propia autorización: responde solo al super admin, al residente de ese domicilio, al
-- personal del fraccionamiento del domicilio, a service_role y a conexiones directas sin JWT
-- (migraciones, pruebas). Para cualquier otro devuelve null.

create or replace function public.medios_domicilio(p_domicilio_id bigint)
returns public.medio_acceso[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when d.es_servicio then coalesce(
             (select array_agg(fm.medio order by fm.medio) from public.fraccionamiento_medios fm
              where fm.fraccionamiento_id = d.fraccionamiento_id), '{}')
           else coalesce(
             (select cpa.medios from public.domicilio_concepto dc
              join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
              where dc.domicilio_id = d.id
              order by dc.id
              limit 1), '{}')
         end
  from public.domicilios d
  where d.id = p_domicilio_id
    and (
      coalesce((select auth.role()), '') in ('service_role', '')
      or (select private.es_super_admin())
      or private.es_residente_de(d.id)
      or (d.fraccionamiento_id = (select private.fraccionamiento_actual())
          and (select private.tiene_rol(array['administrador', 'tesorero', 'comite', 'vigilancia']::public.rol_usuario[])))
    );
$$;

revoke execute on function public.medios_domicilio(bigint) from public, anon;
grant execute on function public.medios_domicilio(bigint) to authenticated, service_role;
