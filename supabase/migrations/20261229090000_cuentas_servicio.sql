-- Cuentas de servicio: domicilios marcados que dan acceso (basura, gas,
-- personal de WEADMI) sin cuotas, pagos ni morosidad.

alter table public.domicilios
  add column es_servicio boolean not null default false,
  add column perfil_servicio_id uuid,
  add column perfil_servicio_nombre text,
  add constraint domicilios_servicio_perfil_check
    check (es_servicio = (perfil_servicio_id is not null)),
  add constraint domicilios_servicio_perfil_nombre_check
    check (not es_servicio or perfil_servicio_nombre is not null);

-- La marca no cambia después de insertar ----------------------------------------
create function private.fn_servicio_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.es_servicio is distinct from old.es_servicio then
    raise exception 'es_servicio no se puede cambiar';
  end if;
  return new;
end;
$$;

create trigger trg_servicio_inmutable
  before update on public.domicilios
  for each row execute function private.fn_servicio_inmutable();

-- Sin cobranza ---------------------------------------------------------------------
create function private.fn_servicio_sin_cobranza()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.domicilios d where d.id = new.domicilio_id and d.es_servicio) then
    raise exception 'cuenta de servicio sin cobranza';
  end if;
  return new;
end;
$$;

create trigger trg_servicio_sin_cobranza before insert on public.domicilio_concepto
  for each row execute function private.fn_servicio_sin_cobranza();
create trigger trg_servicio_sin_cobranza before insert on public.cuotas
  for each row execute function private.fn_servicio_sin_cobranza();
create trigger trg_servicio_sin_cobranza before insert on public.pagos
  for each row execute function private.fn_servicio_sin_cobranza();

-- Morosidad ---------------------------------------------------------------------------
create or replace function private.es_moroso(p_domicilio_id bigint)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when d.es_servicio then false
           else (select count(c.id) from public.cuotas c where c.domicilio_id = d.id and c.estatus_id = 3)
                >= coalesce((select r.cuotas_para_moroso from private.reglas_de(d.fraccionamiento_id) r), 1)
         end
  from public.domicilios d
  where d.id = p_domicilio_id;
$$;

create or replace function private.moroso_efectivo(p_domicilio_id bigint)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when d.es_servicio then false
           when d.acceso_forzado = 'activo' then false
           when d.acceso_forzado = 'inactivo' then true
           else coalesce(private.es_moroso(d.id), false)
         end
  from public.domicilios d
  where d.id = p_domicilio_id;
$$;

create or replace function public.perfil_deseado(p_domicilio_id bigint)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when d.es_servicio then
             case when d.acceso_forzado = 'inactivo' then null else d.perfil_servicio_id end
           when coalesce(private.moroso_efectivo(d.id), false) then cpa.perfil_moroso_id
           else cpa.perfil_corriente_id
         end
  from public.domicilios d
  left join public.domicilio_concepto dc on dc.domicilio_id = d.id and not d.es_servicio
  left join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
  where d.id = p_domicilio_id
    and (d.es_servicio or cpa.id is not null);
$$;

-- Medios permitidos ------------------------------------------------------------------
create function public.medios_domicilio(p_domicilio_id bigint)
returns public.medio_acceso[]
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when d.es_servicio then coalesce(
             (select array_agg(fm.medio order by fm.medio) from public.fraccionamiento_medios fm
              where fm.fraccionamiento_id = d.fraccionamiento_id), '{}')
           else coalesce(
             (select cpa.medios from public.domicilio_concepto dc
              join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
              where dc.domicilio_id = d.id limit 1), '{}')
         end
  from public.domicilios d
  where d.id = p_domicilio_id;
$$;

revoke execute on function public.medios_domicilio(bigint) from public, anon;
grant execute on function public.medios_domicilio(bigint) to authenticated, service_role;

-- authenticated tiene permisos por columna en domicilios (reglas_cobro): se agregan
-- las nuevas. es_servicio no es actualizable (además lo protege el trigger).
grant insert (es_servicio, perfil_servicio_id, perfil_servicio_nombre) on public.domicilios to authenticated;
grant update (perfil_servicio_id, perfil_servicio_nombre) on public.domicilios to authenticated;
