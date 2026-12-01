-- Borrar la cuenta de un residente o de un usuario de gestión no debe fallar por sus pagos:
-- el pago y su movimiento se conservan con user_id nulo.
alter table public.pagos alter column user_id drop not null;
alter table public.pagos drop constraint pagos_user_id_fkey;
alter table public.pagos add constraint pagos_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

alter table public.movimientos_financieros alter column user_id drop not null;
alter table public.movimientos_financieros drop constraint movimientos_financieros_user_id_fkey;
alter table public.movimientos_financieros add constraint movimientos_financieros_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

alter table public.pagos_en_linea alter column user_id drop not null;
alter table public.pagos_en_linea drop constraint pagos_en_linea_user_id_fkey;
alter table public.pagos_en_linea add constraint pagos_en_linea_user_id_fkey
  foreign key (user_id) references auth.users (id) on delete set null;

create or replace view public.reporte_pagos_detalle with (security_invoker = on) as
  select p.id,
    p.user_id,
    coalesce(u.nombre, case when p.user_id is null then 'Usuario eliminado' else 'Pago en línea' end) as nombre_usuario,
    coalesce(u.email, '') as usuario,
    p.fecha_pago,
    p.importe,
    p.metodo_pago_id,
    mp.name as metodo_pago_nombre,
    p.referencia,
    p.domicilio_id,
    (p.recibo is not null) as tiene_recibo
  from public.pagos p
    left join public.perfiles u on u.id = p.user_id
    join public.metodos_pago mp on mp.id = p.metodo_pago_id;
