-- Teléfonos como medio de acceso sincronizado con access-core (spec 2026-11-24, §4.1).
-- telefono_id: id del número en access-core (nulo mientras no se sincroniza).

alter table public.telefonos_acceso add column telefono_id uuid;

-- La cola admite la entidad 'telefono'.
alter table public.sincronizaciones_acceso drop constraint sincronizaciones_acceso_entidad_check;
alter table public.sincronizaciones_acceso
  add constraint sincronizaciones_acceso_entidad_check
  check (entidad in ('domicilio', 'tarjeta', 'control', 'pin', 'telefono'));

-- Backfill: el teléfono de cada residente de un domicilio cuyo tipo de cuota
-- incluye el medio 'telefono'. Un solo registro por (domicilio, teléfono).
-- Respeta el tope por domicilio (trg_telefonos_acceso_tope, fraccionamientos.max_residentes):
-- solo inserta hasta la capacidad restante; los excedentes se omiten en vez de abortar.
insert into public.telefonos_acceso (fraccionamiento_id, domicilio_id, telefono, residente_id)
select c.fraccionamiento_id, c.domicilio_id, c.telefono, c.residente_id
from (
  select u.*,
         row_number() over (partition by u.domicilio_id order by u.es_principal desc nulls last, u.residente_id) as n
  from (
    select distinct on (r.domicilio_id, r.telefono)
      r.fraccionamiento_id, r.domicilio_id, r.telefono, r.id as residente_id, r.es_principal
    from public.residentes r
    join public.domicilio_concepto dc on dc.domicilio_id = r.domicilio_id
    join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
    where r.telefono ~ '^\d{10}$'
      and 'telefono'::public.medio_acceso = any (cpa.medios)
      and not exists (
        select 1 from public.telefonos_acceso t
        where t.domicilio_id = r.domicilio_id and t.telefono = r.telefono
      )
    order by r.domicilio_id, r.telefono, r.es_principal desc nulls last, r.id
  ) u
) c
join public.fraccionamientos f on f.id = c.fraccionamiento_id
where c.n <= f.max_residentes - (
  select count(*) from public.telefonos_acceso t where t.domicilio_id = c.domicilio_id
)
order by c.domicilio_id, c.residente_id;

-- Encola 'telefono crear' para cada teléfono sin sincronizar de un
-- fraccionamiento con instalación y sin tarea pendiente equivalente.
insert into public.sincronizaciones_acceso (fraccionamiento_id, domicilio_id, entidad, entidad_id, operacion)
select t.fraccionamiento_id, t.domicilio_id, 'telefono', t.id, 'crear'
from public.telefonos_acceso t
join public.fraccionamientos f on f.id = t.fraccionamiento_id
where t.telefono_id is null
  and f.instalacion_id is not null
  and not exists (
    select 1 from public.sincronizaciones_acceso s
    where s.entidad = 'telefono' and s.operacion = 'crear'
      and s.entidad_id = t.id and s.estado = 'pendiente'
  );
