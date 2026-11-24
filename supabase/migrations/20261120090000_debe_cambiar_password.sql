-- Carga masiva (spec 2026-11-20-carga-masiva-design §8): las cuentas de residente creadas por la
-- carga masiva con contraseña temporal deben cambiarla antes de usar la app. La marca vive en
-- `cuentas_residente` y solo la escribe service-role (la carga y el endpoint de cambiar contraseña):
-- `authenticated` solo tiene SELECT en la tabla, así que el residente no puede quitársela.

alter table public.cuentas_residente
  add column debe_cambiar_password boolean not null default false;
