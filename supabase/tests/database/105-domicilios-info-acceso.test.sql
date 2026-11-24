begin;
select plan(4);

select tests.crear_escenario();
select tests.crear_datos_negocio();

-- Perfiles del tipo de cuota de A y el domicilio de A sin perfil asignado aún.
update public.concepto_pago_acceso
set perfil_corriente_id = '00000000-0000-0000-0000-0000000000c1',
    perfil_moroso_id = '00000000-0000-0000-0000-0000000000a1'
where fraccionamiento_id = tests.fid('fracc-a');
select set_config('t.d', (select min(id)::text from public.domicilios where fraccionamiento_id = tests.fid('fracc-a')), false);

select tests.autenticar_como('admin.a@test.local');
select is((select acceso from public.domicilios_info where id = current_setting('t.d')::bigint),
  'Sin sincronizar', 'sin perfil asignado -> Sin sincronizar');
reset role;

update public.domicilios set perfil_asignado_id = '00000000-0000-0000-0000-0000000000c1'
where id = current_setting('t.d')::bigint;
select tests.autenticar_como('admin.a@test.local');
select is((select acceso from public.domicilios_info where id = current_setting('t.d')::bigint),
  'Activo', 'perfil al corriente aplicado -> Activo');
reset role;

update public.domicilios
set perfil_asignado_id = '00000000-0000-0000-0000-0000000000a1', acceso_forzado = 'inactivo'
where id = current_setting('t.d')::bigint;
select tests.autenticar_como('admin.a@test.local');
select is((select acceso || '/' || acceso_manual from public.domicilios_info where id = current_setting('t.d')::bigint),
  'Inactivo/true', 'perfil moroso aplicado con ajuste manual -> Inactivo y manual');
reset role;

update public.domicilios set perfil_asignado_id = '00000000-0000-0000-0000-0000000000ff'
where id = current_setting('t.d')::bigint;
select tests.autenticar_como('admin.a@test.local');
select is((select acceso from public.domicilios_info where id = current_setting('t.d')::bigint),
  'Sin sincronizar', 'perfil distinto a los del tipo -> Sin sincronizar');
reset role;

select * from finish();
rollback;
