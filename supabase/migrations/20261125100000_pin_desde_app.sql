-- PIN desde la app: el residente principal genera el PIN de su domicilio si aún no tiene.
-- estado_app_domicilio agrega puede_generar_pin y pin_disponible; pin_generaciones es el
-- candado (service-role) que evita que dos principales generen a la vez.

create table public.pin_generaciones (
  domicilio_id bigint primary key references public.domicilios (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.pin_generaciones enable row level security;
-- Sin políticas: solo el service-role la usa.
revoke all on public.pin_generaciones from anon, authenticated;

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
  v_pin text;
  v_disponible boolean;
  v_principal boolean;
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
  v_disponible := v_dom.instalacion_id is not null and v_dom.titular_id is not null;
  v_puede := not v_moroso and v_disponible;

  -- Solo oculta: quitar un medio nunca borra nada en access-core.
  v_mostrar_pin := coalesce((
    select 'pin'::public.medio_acceso = any (cpa.medios)
    from public.domicilio_concepto dc
    join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
    where dc.domicilio_id = p_domicilio_id
    limit 1
  ), false);

  select p.pin into v_pin from public.pines_acceso p where p.domicilio_id = p_domicilio_id;

  v_principal := exists (
    select 1 from public.residentes r
    where r.domicilio_id = p_domicilio_id
      and r.user_id = (select auth.uid())
      and r.es_principal is true
  );

  return jsonb_build_object(
    'domicilio', jsonb_build_object('id', v_dom.id, 'direccion', v_dom.direccion),
    'fraccionamiento', jsonb_build_object('nombre', v_dom.nombre),
    'moroso', v_moroso,
    'mostrar_pin', v_mostrar_pin,
    'pin', case when v_mostrar_pin then v_pin end,
    'pin_disponible', v_disponible,
    'puede_generar_pin', v_principal and v_pin is null and v_mostrar_pin and v_disponible,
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
