-- Tope de domicilios por fraccionamiento (por defecto 150). Solo la plataforma lo cambia
-- (trg_fraccionamientos_solo_max ya impide al administrador tocar otras columnas).
-- Bajar el tope no borra nada: solo impide dar de alta más domicilios.

alter table public.fraccionamientos
  add column max_domicilios integer not null default 150,
  add constraint fraccionamientos_max_domicilios_check check (max_domicilios between 1 and 10000);

grant update (max_domicilios) on public.fraccionamientos to authenticated;

-- Security definer: cuenta todos los domicilios del fraccionamiento sin importar RLS. Bloquea la
-- fila del fraccionamiento para serializar altas concurrentes (carga masiva, varios usuarios).
create function private.fn_validar_tope_domicilios()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tope integer;
  v_total bigint;
begin
  select f.max_domicilios into v_tope
  from public.fraccionamientos f
  where f.id = new.fraccionamiento_id
  for update;

  if v_tope is null then
    return new; -- La FK reporta el fraccionamiento inexistente.
  end if;

  select count(*) into v_total from public.domicilios where fraccionamiento_id = new.fraccionamiento_id;
  if v_total >= v_tope then
    raise exception 'Este fraccionamiento ya tiene el máximo de domicilios (%).', v_tope
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger trg_domicilios_tope
  before insert on public.domicilios
  for each row execute function private.fn_validar_tope_domicilios();
