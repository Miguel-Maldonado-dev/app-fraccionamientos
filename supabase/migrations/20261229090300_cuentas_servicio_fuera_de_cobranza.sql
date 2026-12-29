-- Cuentas de servicio, tarea 3: fuera de cobranza e indicadores.
-- Redefiniciones desde su última versión:
--   private.fn_validar_tope_domicilios  20261128090000 (no cuenta ni bloquea cuentas de servicio)
--   public.resumen_domicilios           20261207090300 (excluye cuentas de servicio)
--   private.moroso_efectivo             20261229090000 (servicio: solo el acceso forzado inactivo)
--   public.domicilios_info              20261229090100 (servicio forzado inactivo -> 'Inactivo')
-- Nuevo: trg_servicio_sin_cobranza en pagos_en_linea (único pago con domicilio_id además de pagos).
--
-- Auditadas sin cambio (las cuentas de servicio no pueden tener domicilio_concepto, cuotas,
-- pagos ni pagos_en_linea, así que todo lo que parte de esas tablas ya las excluye):
-- generar_cuotas / private.generar_cuotas_de / procesar_reglas_cobro (parten de domicilio_concepto),
-- resumen_cuotas_periodo, resumen_pagos, resumen_financiero_completo (movimientos), reporte_pagos_detalle,
-- reporte_pagos_en_linea, cuotas_info, pagos_info, domicilio_concepto_info, actualizar_estatus_cuotas.
-- Consola de cobranza (cobranza_*): por fraccionamiento (cuotas_plataforma), no lee domicilios.
-- pagos_plataforma / pagos_extra_plataforma: sin domicilio_id.

-- Tope de domicilios ------------------------------------------------------------------
create or replace function private.fn_validar_tope_domicilios()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tope integer;
  v_total bigint;
begin
  -- Las cuentas de servicio no son domicilios del fraccionamiento: ni cuentan ni se topan.
  if new.es_servicio then
    return new;
  end if;

  select f.max_domicilios into v_tope
  from public.fraccionamientos f
  where f.id = new.fraccionamiento_id
  for update;

  if v_tope is null then
    return new; -- La FK reporta el fraccionamiento inexistente.
  end if;

  select count(*) into v_total
  from public.domicilios
  where fraccionamiento_id = new.fraccionamiento_id
    and not es_servicio;
  if v_total >= v_tope then
    raise exception 'Este fraccionamiento ya tiene el máximo de domicilios (%).', v_tope
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Indicadores de domicilios -----------------------------------------------------------
create or replace function public.resumen_domicilios(
  p_q text default null,
  p_estatus text default null,
  p_tipo_cuota text default null,
  p_acceso text default null
)
returns table (total bigint, al_corriente bigint, morosos bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where d.estatus = 'Al corriente'),
    count(*) filter (where d.estatus = 'Moroso')
  from public.buscar_domicilios(p_q, p_estatus, p_tipo_cuota, p_acceso) d
  where not d.es_servicio
$$;

-- Acceso forzado en cuentas de servicio -------------------------------------------------
-- Nunca son morosas (es_moroso = false), pero el ajuste manual a inactivo las bloquea igual
-- que a un domicilio: estado_app_domicilio, vigilancia y perfil_deseado lo respetan.
create or replace function private.moroso_efectivo(p_domicilio_id bigint)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case
           when d.es_servicio then d.acceso_forzado is not distinct from 'inactivo'
           when d.acceso_forzado = 'activo' then false
           when d.acceso_forzado = 'inactivo' then true
           else coalesce(private.es_moroso(d.id), false)
         end
  from public.domicilios d
  where d.id = p_domicilio_id;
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
            WHEN d.es_servicio AND d.acceso_forzado = 'inactivo'::text THEN 'Inactivo'::text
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

-- Pagos en línea --------------------------------------------------------------------------
create trigger trg_servicio_sin_cobranza before insert on public.pagos_en_linea
  for each row execute function private.fn_servicio_sin_cobranza();
