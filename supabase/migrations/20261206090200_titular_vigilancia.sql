-- Titular "Vigilancia WEADMI" en access-core para las aperturas desde caseta, y el perfil que tiene asignado.
alter table public.fraccionamientos
  add column titular_vigilancia_id uuid null,
  add column perfil_vigilancia_id uuid null;

comment on column public.fraccionamientos.titular_vigilancia_id is 'Id en access-core del titular persona "Vigilancia WEADMI".';
comment on column public.fraccionamientos.perfil_vigilancia_id is 'Id en access-core del perfil (permiso) asignado al titular de vigilancia.';
