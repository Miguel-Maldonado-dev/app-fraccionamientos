-- buscar_domicilios devuelve también las columnas nuevas de domicilios_info (es_servicio,
-- perfil_servicio_nombre), antes de `orden`. Última versión: 20261207090500. Cambia el tipo de
-- retorno: drop + create con la misma seguridad y los mismos permisos.
-- resumen_domicilios sigue llamándola (el cuerpo SQL no crea dependencia).

drop function public.buscar_domicilios(text, text, text, text);

create function public.buscar_domicilios(
  p_q text default null,
  p_estatus text default null,
  p_tipo_cuota text default null,
  p_acceso text default null
)
returns table (
  id bigint, direccion text, fecha_alta date, observaciones text, residente_principal text, id_concepto bigint,
  tipo_cuota text, medios public.medio_acceso[], estatus text, acceso text, acceso_manual boolean,
  es_servicio boolean, perfil_servicio_nombre text,
  orden bigint
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.id, d.direccion, d.fecha_alta, d.observaciones, d.residente_principal, d.id_concepto,
         d.tipo_cuota, d.medios, d.estatus, d.acceso, d.acceso_manual,
         d.es_servicio, d.perfil_servicio_nombre,
         row_number() over (order by d.direccion collate public.natural_es, d.id)
  from public.domicilios_info d
  where (public.texto_busqueda(p_q) = ''
         or strpos(public.texto_busqueda(d.direccion), public.texto_busqueda(p_q)) > 0
         or strpos(public.texto_busqueda(d.residente_principal), public.texto_busqueda(p_q)) > 0)
    and (p_estatus is null or d.estatus = p_estatus)
    and (p_tipo_cuota is null
         or (p_tipo_cuota = '__sin_tipo__' and d.tipo_cuota is null)
         or d.tipo_cuota = p_tipo_cuota)
    and (p_acceso is null
         or (p_acceso = 'manual' and d.acceso_manual)
         or d.acceso = p_acceso)
$$;

revoke execute on function public.buscar_domicilios(text, text, text, text) from public, anon;
grant execute on function public.buscar_domicilios(text, text, text, text) to authenticated;
