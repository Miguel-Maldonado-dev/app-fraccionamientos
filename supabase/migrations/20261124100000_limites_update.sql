-- Los topes por domicilio se validan al insertar; mover una fila a otro domicilio los
-- evadiría. Ninguna ruta de la app cambia domicilio_id: se bloquea con un trigger (también
-- para service-role) y se retira el privilegio de columna a authenticated.

create function private.fn_bloquear_cambio_domicilio()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.domicilio_id is distinct from old.domicilio_id then
    raise exception 'No se puede mover a otro domicilio.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function private.fn_bloquear_cambio_domicilio() from public, anon, authenticated;

create trigger trg_residentes_domicilio_fijo
  before update of domicilio_id on public.residentes
  for each row execute function private.fn_bloquear_cambio_domicilio();
create trigger trg_tarjetas_acceso_domicilio_fijo
  before update of domicilio_id on public.tarjetas_acceso
  for each row execute function private.fn_bloquear_cambio_domicilio();
create trigger trg_controles_acceso_domicilio_fijo
  before update of domicilio_id on public.controles_acceso
  for each row execute function private.fn_bloquear_cambio_domicilio();
create trigger trg_telefonos_acceso_domicilio_fijo
  before update of domicilio_id on public.telefonos_acceso
  for each row execute function private.fn_bloquear_cambio_domicilio();

-- Privilegios: update en todas las columnas que ya tenía authenticated, salvo domicilio_id.
revoke update (domicilio_id) on public.residentes from authenticated;

revoke update on public.tarjetas_acceso from authenticated;
grant update (id, created_at, fraccionamiento_id, numero, tarjeta_id, descripcion)
  on public.tarjetas_acceso to authenticated;

revoke update on public.controles_acceso from authenticated;
grant update (id, created_at, fraccionamiento_id, control_id, descripcion, botones)
  on public.controles_acceso to authenticated;

revoke update on public.telefonos_acceso from authenticated;
grant update (id, created_at, fraccionamiento_id, telefono, residente_id)
  on public.telefonos_acceso to authenticated;
