-- tarea_sincronizacion_valida acepta la entidad 'telefono' (como 'tarjeta', contra telefonos_acceso).
-- Resto de la función sin cambios respecto a 20261112090000_medios_acceso.sql.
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
      when 'telefono' then exists (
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
