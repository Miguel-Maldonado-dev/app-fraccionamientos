-- Rol vigilancia (spec 2026-11-30 §4.4): aperturas desde caseta en la bitácora aperturas_remotas.
alter table public.aperturas_remotas alter column domicilio_id drop not null;

alter table public.aperturas_remotas
  add column origen text not null default 'app',
  add column motivo text,
  add column nota text,
  add constraint aperturas_remotas_origen_check check (origen in ('app', 'vigilancia')),
  add constraint aperturas_remotas_nota_check check (nota is null or char_length(nota) <= 120),
  add constraint aperturas_remotas_motivo_check check (
    motivo is null or motivo in ('visita', 'proveedor', 'paqueteria', 'emergencia', 'sin_medio', 'otro')
  );

create index aperturas_remotas_fracc_origen_created_idx
  on public.aperturas_remotas (fraccionamiento_id, origen, created_at desc);

-- Administrador: todas las de su fraccionamiento. Vigilancia: solo las suyas (origen vigilancia).
drop policy aperturas_remotas_select on public.aperturas_remotas;
create policy aperturas_remotas_select on public.aperturas_remotas
  for select to authenticated
  using (
    (select private.es_super_admin())
    or (
      fraccionamiento_id = (select private.fraccionamiento_actual())
      and (
        (select private.tiene_rol(array['administrador']::public.rol_usuario[]))
        or (
          origen = 'vigilancia'
          and user_id = (select auth.uid())
          and (select private.tiene_rol(array['vigilancia']::public.rol_usuario[]))
        )
      )
    )
  );
