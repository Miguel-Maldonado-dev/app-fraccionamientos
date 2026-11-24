-- Límites por domicilio: el super admin fija por fraccionamiento cuántos residentes,
-- tarjetas y controles puede tener cada domicilio. Los teléfonos de acceso usan el
-- tope de residentes. El administrador sigue pudiendo cambiar solo max_residentes_app
-- (trg_fraccionamientos_solo_max bloquea las columnas nuevas).

alter table public.fraccionamientos
  add column max_residentes smallint not null default 5,
  add column max_tarjetas smallint not null default 5,
  add column max_controles smallint not null default 2;

-- Fraccionamientos que ya permitían más residentes con app que el tope nuevo.
update public.fraccionamientos
  set max_residentes = max_residentes_app
  where max_residentes_app > max_residentes;

alter table public.fraccionamientos
  drop constraint fraccionamientos_max_residentes_app_check,
  add constraint fraccionamientos_max_residentes_check check (max_residentes between 1 and 50),
  add constraint fraccionamientos_max_tarjetas_check check (max_tarjetas between 1 and 50),
  add constraint fraccionamientos_max_controles_check check (max_controles between 1 and 50),
  add constraint fraccionamientos_max_residentes_app_check
    check (max_residentes_app between 1 and 50 and max_residentes_app <= max_residentes);

-- Si el super admin baja max_residentes, max_residentes_app se ajusta en el mismo update.
create function private.fn_fraccionamientos_ajustar_max_app()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.max_residentes is distinct from old.max_residentes
     and new.max_residentes_app > new.max_residentes then
    new.max_residentes_app := new.max_residentes;
  end if;
  return new;
end;
$$;

create trigger trg_fraccionamientos_ajustar_max_app
  before update of max_residentes on public.fraccionamientos
  for each row execute function private.fn_fraccionamientos_ajustar_max_app();

-- Tope por domicilio ------------------------------------------------------------------
-- Security definer: cuenta todas las filas del domicilio sin importar RLS. Bloquea la
-- fila del domicilio para serializar altas concurrentes.

create function private.fn_validar_tope_domicilio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tope smallint;
  v_total bigint;
  v_nombre text;
begin
  select case tg_table_name
           when 'residentes' then f.max_residentes
           when 'telefonos_acceso' then f.max_residentes
           when 'tarjetas_acceso' then f.max_tarjetas
           when 'controles_acceso' then f.max_controles
         end
    into v_tope
  from public.domicilios d
  join public.fraccionamientos f on f.id = d.fraccionamiento_id
  where d.id = new.domicilio_id
  for update of d;

  if v_tope is null then
    return new; -- La FK reporta el domicilio inexistente.
  end if;

  case tg_table_name
    when 'residentes' then
      select count(*) into v_total from public.residentes where domicilio_id = new.domicilio_id;
      v_nombre := 'residentes';
    when 'telefonos_acceso' then
      select count(*) into v_total from public.telefonos_acceso where domicilio_id = new.domicilio_id;
      v_nombre := 'teléfonos';
    when 'tarjetas_acceso' then
      select count(*) into v_total from public.tarjetas_acceso where domicilio_id = new.domicilio_id;
      v_nombre := 'tarjetas';
    else
      select count(*) into v_total from public.controles_acceso where domicilio_id = new.domicilio_id;
      v_nombre := 'controles';
  end case;

  if v_total >= v_tope then
    raise exception 'Este domicilio ya tiene el máximo de % (%).', v_nombre, v_tope
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function private.fn_validar_tope_domicilio() from public, anon, authenticated;

create trigger trg_residentes_tope
  before insert on public.residentes
  for each row execute function private.fn_validar_tope_domicilio();
create trigger trg_tarjetas_acceso_tope
  before insert on public.tarjetas_acceso
  for each row execute function private.fn_validar_tope_domicilio();
create trigger trg_controles_acceso_tope
  before insert on public.controles_acceso
  for each row execute function private.fn_validar_tope_domicilio();
create trigger trg_telefonos_acceso_tope
  before insert on public.telefonos_acceso
  for each row execute function private.fn_validar_tope_domicilio();
