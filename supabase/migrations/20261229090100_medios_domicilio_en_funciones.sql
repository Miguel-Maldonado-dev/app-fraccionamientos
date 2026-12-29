-- Cuentas de servicio, tarea 2: los medios de un domicilio salen de
-- public.medios_domicilio() (servicio: catálogo del fraccionamiento; normal: tipo de cuota).
-- Redefiniciones desde su última versión:
--   public.medios_domicilio      20261229090000 (orden determinista)
--   public.estado_app_domicilio  20261126110000
--   public.domicilios_info       20261126100000 (columnas nuevas al final)
-- fn_proteger_medio_en_uso y tarea_sincronizacion_valida no leen los medios de un
-- domicilio (la primera es por fraccionamiento/tipo de cuota; la segunda valida ids), no cambian.

create or replace function public.medios_domicilio(p_domicilio_id bigint)
returns public.medio_acceso[]
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when d.es_servicio then coalesce(
             (select array_agg(fm.medio order by fm.medio) from public.fraccionamiento_medios fm
              where fm.fraccionamiento_id = d.fraccionamiento_id), '{}')
           else coalesce(
             (select cpa.medios from public.domicilio_concepto dc
              join public.concepto_pago_acceso cpa on cpa.concepto_pago_id = dc.concepto_id
              where dc.domicilio_id = d.id
              order by dc.id
              limit 1), '{}')
         end
  from public.domicilios d
  where d.id = p_domicilio_id;
$$;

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

  select d.id, d.direccion, d.titular_id, d.acceso_forzado, f.id as fraccionamiento_id, f.nombre, f.instalacion_id
    into v_dom
  from public.domicilios d
  join public.fraccionamientos f on f.id = d.fraccionamiento_id
  where d.id = p_domicilio_id;

  v_moroso := coalesce(private.moroso_efectivo(p_domicilio_id), false);
  v_disponible := v_dom.instalacion_id is not null and v_dom.titular_id is not null;
  v_puede := not v_moroso and v_disponible;

  -- Solo oculta: quitar un medio nunca borra nada en access-core.
  v_mostrar_pin := coalesce('pin'::public.medio_acceso = any (public.medios_domicilio(p_domicilio_id)), false);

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
    -- Acceso efectivo y su motivo: un ajuste manual a inactivo no es adeudo (p. ej. sanción por reglamento).
    'acceso', case when v_moroso then 'inactivo' else 'activo' end,
    'motivo', case
                when not v_moroso then null
                when v_dom.acceso_forzado = 'inactivo' then 'administracion'
                else 'adeudo'
              end,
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


create or replace view public.domicilios_info with (security_invoker=on) as
 SELECT d.id,
    d.direccion,
    d.fecha_alta,
    d.observaciones,
    COALESCE(r.nombre, 'Sin información'::text) AS residente_principal,
    dc.concepto_id AS id_concepto,
    cp.nombre AS tipo_cuota,
    public.medios_domicilio(d.id) AS medios,
        CASE
            WHEN (EXISTS ( SELECT 1
               FROM public.cuotas c
              WHERE c.domicilio_id = d.id AND c.estatus_id = 3)) THEN 'Moroso'::text
            ELSE 'Al corriente'::text
        END AS estatus,
        CASE
            WHEN d.es_servicio AND d.perfil_asignado_id IS NOT NULL AND d.perfil_asignado_id = d.perfil_servicio_id THEN 'Activo'::text
            WHEN d.perfil_asignado_id IS NOT NULL AND d.perfil_asignado_id = cpa.perfil_corriente_id THEN 'Activo'::text
            WHEN d.perfil_asignado_id IS NOT NULL AND d.perfil_asignado_id = cpa.perfil_moroso_id THEN 'Inactivo'::text
            ELSE 'Sin sincronizar'::text
        END AS acceso,
    d.acceso_forzado IS NOT NULL AS acceso_manual,
    d.es_servicio,
    d.perfil_servicio_nombre
   FROM public.domicilios d
     LEFT JOIN public.residentes r ON r.domicilio_id = d.id AND r.es_principal = true
     LEFT JOIN public.domicilio_concepto dc ON dc.domicilio_id = d.id
     LEFT JOIN public.conceptos_pago cp ON cp.id = dc.concepto_id
     LEFT JOIN public.concepto_pago_acceso cpa ON cpa.concepto_pago_id = cp.id;
