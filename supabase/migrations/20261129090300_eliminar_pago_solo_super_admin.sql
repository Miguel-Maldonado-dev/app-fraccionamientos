-- Solo el super admin elimina pagos de la plataforma: cobranza registra, cancela y reactiva cuotas,
-- pero no deshace un pago ya aplicado (puede haberse enviado su comprobante).
create or replace function public.cobranza_eliminar_pago(p_pago_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuota_id bigint;
begin
  if not (select private.es_super_admin_estricto()) then
    raise exception 'Solo el super admin puede eliminar pagos' using errcode = '42501';
  end if;
  delete from public.pagos_plataforma where id = p_pago_id returning cuota_id into v_cuota_id;
  if v_cuota_id is null then
    raise exception 'pago no encontrado' using errcode = 'P0002';
  end if;
  update public.cuotas_plataforma set estatus = 'pendiente' where id = v_cuota_id;
end;
$$;
