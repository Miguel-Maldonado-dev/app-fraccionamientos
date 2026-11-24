-- Tipos de cuota desde la consola: el super admin puede crear/editar (y deshacer
-- una creación fallida) en cualquier fraccionamiento. 20261111195931 había dejado
-- estas políticas solo para el administrador del fraccionamiento actual.
-- Además, estado_app_domicilio indica si el domicilio muestra su PIN (mostrar_pin).

-- conceptos_pago --------------------------------------------------------

drop policy conceptos_pago_insert on public.conceptos_pago;
create policy conceptos_pago_insert on public.conceptos_pago
  for insert to authenticated
  with check (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

drop policy conceptos_pago_update on public.conceptos_pago;
create policy conceptos_pago_update on public.conceptos_pago
  for update to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  )
  with check (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

drop policy conceptos_pago_delete on public.conceptos_pago;
create policy conceptos_pago_delete on public.conceptos_pago
  for delete to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

-- concepto_pago_acceso --------------------------------------------------

drop policy concepto_pago_acceso_insert on public.concepto_pago_acceso;
create policy concepto_pago_acceso_insert on public.concepto_pago_acceso
  for insert to authenticated
  with check (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

drop policy concepto_pago_acceso_update on public.concepto_pago_acceso;
create policy concepto_pago_acceso_update on public.concepto_pago_acceso
  for update to authenticated
  using (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  )
  with check (
    (select private.es_super_admin())
    or (fraccionamiento_id = (select private.fraccionamiento_actual())
        and (select private.tiene_rol(array['administrador']::public.rol_usuario[])))
  );

-- estado_app_domicilio -------------------------------------------------------

create or replace function public.estado_app_domicilio(p_domicilio_id bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_dom record;
  v_moroso boolean;
  v_puede boolean;
  v_mostrar_pin boolean;
begin
  if not coalesce(private.es_residente_de(p_domicilio_id), false) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  select d.id, d.direccion, d.titular_id, f.id as fraccionamiento_id, f.nombre, f.instalacion_id
    into v_dom
  from public.domicilios d
  join public.fraccionamientos f on f.id = d.fraccionamiento_id
  where d.id = p_domicilio_id;

  v_moroso := coalesce(private.moroso_efectivo(p_domicilio_id), false);
  v_puede := not v_moroso and v_dom.instalacion_id is not null and v_dom.titular_id is not null;

  -- Solo oculta: quitar un medio nunca borra nada en access-core.
  v_mostrar_pin := coalesce((
    select 'pin'::public.medio_acceso = any (cpa.medios)
    from public.domicilio_concepto dc
    join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
    where dc.domicilio_id = p_domicilio_id
    limit 1
  ), false);

  return jsonb_build_object(
    'domicilio', jsonb_build_object('id', v_dom.id, 'direccion', v_dom.direccion),
    'fraccionamiento', jsonb_build_object('nombre', v_dom.nombre),
    'moroso', v_moroso,
    'mostrar_pin', v_mostrar_pin,
    'pin', case when v_mostrar_pin
             then (select p.pin from public.pines_acceso p where p.domicilio_id = p_domicilio_id)
           end,
    'botones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', b.id,
               'orden', b.orden,
               'nombre', b.nombre,
               'icono', b.icono,
               'ancho_completo', b.ancho_completo,
               'estilo', b.estilo,
               'habilitado', v_puede and b.salida_id is not null
             ) order by b.orden)
      from public.app_botones b
      where b.fraccionamiento_id = v_dom.fraccionamiento_id
    ), '[]'::jsonb)
  );
end;
$$;
