-- El endpoint POST /api/app/password lee y escribe intentos_password con service-role, pero la
-- migración que creó la tabla le retiró también esos permisos: la consulta fallaba y el cambio de
-- contraseña respondía "No se pudo cambiar la contraseña".
grant select, insert, delete on public.intentos_password to service_role;
