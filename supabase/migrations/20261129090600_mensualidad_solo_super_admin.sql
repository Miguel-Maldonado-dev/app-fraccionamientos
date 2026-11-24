-- Solo el super admin cambia la mensualidad de un fraccionamiento; cobranza solo la consulta.
create or replace function public.cobranza_actualizar_mensualidad(p_fraccionamiento_id bigint, p_mensualidad numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select private.es_super_admin_estricto()) then
    raise exception 'Solo el super admin puede cambiar la mensualidad' using errcode = '42501';
  end if;
  if p_mensualidad is null or p_mensualidad < 0 then
    raise exception 'Mensualidad inválida' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fraccionamientos where id = p_fraccionamiento_id) then
    raise exception 'fraccionamiento no encontrado' using errcode = 'P0002';
  end if;
  insert into public.fraccionamientos_mensualidad (fraccionamiento_id, mensualidad, updated_at, updated_by)
  values (p_fraccionamiento_id, p_mensualidad, now(), (select auth.uid()))
  on conflict (fraccionamiento_id) do update
    set mensualidad = excluded.mensualidad, updated_at = excluded.updated_at, updated_by = excluded.updated_by;
end;
$$;
