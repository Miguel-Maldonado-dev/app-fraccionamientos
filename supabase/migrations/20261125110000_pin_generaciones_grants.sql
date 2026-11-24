-- El endpoint de la app usa service-role para tomar y liberar el candado de generación de PIN.
grant select, insert, delete on table public.pin_generaciones to service_role;
