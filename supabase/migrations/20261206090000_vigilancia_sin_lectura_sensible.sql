-- Rol vigilancia (guardia de caseta): deja de leer información financiera, medios de acceso y residentes.
-- Solo se quita 'vigilancia' de las políticas SELECT que lo incluían; el resto de los roles conserva
-- exactamente su acceso. Las vistas (cuotas_info, residentes_info, domicilios_info, etc.) son
-- security_invoker, así que heredan este cierre. Las políticas que ya excluían a vigilancia
-- (pagos, movimientos_financieros, recargo_cuota, descuento_cuota, pagos_en_linea, conceptos de
-- recargo/descuento, pines_acceso) no cambian. La vista restringida de domicilios para vigilancia
-- llegará por un RPC security definer (Task 2).

alter policy cuotas_select on public.cuotas
  using (
    fraccionamiento_id = (select private.fraccionamiento_actual())
    and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
  );

alter policy tarjetas_acceso_select on public.tarjetas_acceso
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

alter policy controles_acceso_select on public.controles_acceso
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

alter policy telefonos_acceso_select on public.telefonos_acceso
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

alter policy residentes_select on public.residentes
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

-- Conceptos de cobro y su asignación a domicilios: montos, no los necesita la caseta.
alter policy conceptos_pago_select on public.conceptos_pago
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

alter policy domicilio_concepto_select on public.domicilio_concepto
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

alter policy concepto_pago_acceso_select on public.concepto_pago_acceso
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );

-- Cola de sincronización de medios de acceso (incluye identificadores de tarjetas/controles/pines).
alter policy sincronizaciones_acceso_select on public.sincronizaciones_acceso
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (select private.tiene_rol(array['administrador', 'tesorero', 'comite']::public.rol_usuario[]))
    )
  );
