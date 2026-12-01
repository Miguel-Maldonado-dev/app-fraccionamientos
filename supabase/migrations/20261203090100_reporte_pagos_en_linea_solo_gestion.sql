-- Revisión ronda 1: el residente no debe leer el reporte (comisión, detalle, payment_intent).
-- Mismo filtro que la política de gestión pagos_en_linea_select.
create or replace view public.reporte_pagos_en_linea with (security_invoker = on) as
with intentos as (
  select pel.*,
    -- Comisión del intento como en registrar_pago_en_linea: si la absorbe el fraccionamiento
    -- (comision = 0) es el egreso estimado con IVA; si no, la cobrada de más al residente.
    case when pel.comision = 0
      then round(pel.total * pel.tarifa_pct * 1.16 + pel.tarifa_fijo * 1.16, 2)
      else pel.comision end as comision_intento,
    case when pel.comision = 0 then 'fraccionamiento' else 'residente' end as comision_a_cargo,
    (select r.nombre from public.residentes r
      where r.user_id = pel.user_id and r.domicilio_id = pel.domicilio_id
      order by r.es_principal desc nulls last, r.id limit 1) as nombre_residente
  from public.pagos_en_linea pel
  where pel.estado in ('pagado', 'revisar')
    and pel.fraccionamiento_id = (select private.fraccionamiento_actual())
    and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
)
select
  'p' || p.id as clave,
  i.id as intento_id,
  p.id as pago_id,
  i.fraccionamiento_id,
  i.estado,
  p.fecha_pago,
  i.domicilio_id,
  d.direccion,
  coalesce(i.nombre_residente, 'Residente eliminado') as residente,
  ci.concepto,
  ci.periodo,
  p.importe,
  -- La comisión va una sola vez, en el primer pago del intento.
  case when row_number() over (partition by i.id order by p.id) = 1 then i.comision_intento end as comision,
  i.comision_a_cargo,
  coalesce(i.payment_intent_id, p.recibo #>> '{stripe,payment_intent}') as payment_intent_id,
  i.detalle
from intentos i
  join public.pagos p on p.pago_en_linea_id = i.id
  left join public.domicilios d on d.id = i.domicilio_id
  left join public.cuotas_info ci on ci.id = p.cuota_id
where i.estado = 'pagado'
union all
select
  'i' || i.id,
  i.id,
  null::bigint,
  i.fraccionamiento_id,
  i.estado,
  (coalesce(i.pagado_at, i.created_at) at time zone 'America/Mexico_City')::date,
  i.domicilio_id,
  d.direccion,
  coalesce(i.nombre_residente, 'Residente eliminado'),
  null::text,
  null::text,
  i.importe,
  i.comision_intento,
  i.comision_a_cargo,
  i.payment_intent_id,
  i.detalle
from intentos i
  left join public.domicilios d on d.id = i.domicilio_id
where i.estado = 'revisar';

revoke all on public.reporte_pagos_en_linea from anon, authenticated;
grant select on public.reporte_pagos_en_linea to authenticated, service_role;
