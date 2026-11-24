-- Estado del acceso APLICADO en access-core (no el deseado): compara el perfil asignado al domicilio
-- con los perfiles de su tipo de cuota. 'Activo' = perfil al corriente; 'Inactivo' = perfil moroso;
-- 'Sin sincronizar' = sin perfil o uno distinto. `acceso_manual` = ajuste manual del administrador.
-- Las columnas nuevas van al final (create or replace view solo permite agregar al final).

create or replace view public.domicilios_info with (security_invoker=on) as
 SELECT d.id,
    d.direccion,
    d.fecha_alta,
    d.observaciones,
    COALESCE(r.nombre, 'Sin información'::text) AS residente_principal,
    dc.concepto_id AS id_concepto,
    cp.nombre AS tipo_cuota,
    COALESCE(cpa.medios, '{}'::public.medio_acceso[]) AS medios,
        CASE
            WHEN (EXISTS ( SELECT 1
               FROM public.cuotas c
              WHERE c.domicilio_id = d.id AND c.estatus_id = 3)) THEN 'Moroso'::text
            ELSE 'Al corriente'::text
        END AS estatus,
        CASE
            WHEN d.perfil_asignado_id IS NOT NULL AND d.perfil_asignado_id = cpa.perfil_corriente_id THEN 'Activo'::text
            WHEN d.perfil_asignado_id IS NOT NULL AND d.perfil_asignado_id = cpa.perfil_moroso_id THEN 'Inactivo'::text
            ELSE 'Sin sincronizar'::text
        END AS acceso,
    d.acceso_forzado IS NOT NULL AS acceso_manual
   FROM public.domicilios d
     LEFT JOIN public.residentes r ON r.domicilio_id = d.id AND r.es_principal = true
     LEFT JOIN public.domicilio_concepto dc ON dc.domicilio_id = d.id
     LEFT JOIN public.conceptos_pago cp ON cp.id = dc.concepto_id
     LEFT JOIN public.concepto_pago_acceso cpa ON cpa.concepto_pago_id = cp.id;
