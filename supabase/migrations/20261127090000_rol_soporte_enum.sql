-- Rol de plataforma "soporte": mismos privilegios que el super admin, salvo administrar a los
-- usuarios de la consola. Va en su propia migración: un valor nuevo de enum no puede usarse en la
-- misma transacción en que se agrega.
alter type public.rol_usuario add value if not exists 'soporte';
