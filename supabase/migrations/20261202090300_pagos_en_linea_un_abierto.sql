-- Un solo intento abierto por cuota, garantizado en la base: se serializa por domicilio
-- y se rechaza con SQLSTATE P0010 ('intento_abierto') si una cuota ya está en otro intento abierto.
create or replace function private.fn_pagos_en_linea_un_abierto()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado <> 'abierto' then
    return new;
  end if;
  if new.domicilio_id is not null then
    perform 1 from public.domicilios where id = new.domicilio_id for update;
  end if;
  if exists (
    select 1
    from public.pagos_en_linea o
    cross join lateral jsonb_array_elements(o.cuotas) oc
    where o.estado = 'abierto'
      and o.id <> new.id
      and o.fraccionamiento_id = new.fraccionamiento_id
      and o.domicilio_id is not distinct from new.domicilio_id
      and (oc ->> 'cuota_id') in (select n ->> 'cuota_id' from jsonb_array_elements(new.cuotas) n)
  ) then
    raise exception 'intento_abierto' using errcode = 'P0010';
  end if;
  return new;
end;
$$;

create trigger trg_pagos_en_linea_un_abierto
  before insert or update of estado, cuotas on public.pagos_en_linea
  for each row execute function private.fn_pagos_en_linea_un_abierto();
