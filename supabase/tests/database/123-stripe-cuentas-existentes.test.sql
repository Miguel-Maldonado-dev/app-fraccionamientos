begin;
select plan(17);

select tests.crear_escenario();

-- Esquema.
select col_default_is('public', 'stripe_cuentas', 'origen', 'creada', 'origen por omisión creada');
select has_table('public', 'stripe_invitaciones', 'existe stripe_invitaciones');

-- Unicidad: creada vs creada; vinculada vs creada; vinculadas repetidas permitidas.
insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (tests.fid('fracc-a'), 'acct_CRE1', 'creada');
select throws_ok(format($$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (%s, 'acct_CRE1', 'creada')$$, tests.fid('fracc-b')), '23505', null, 'creada duplicada falla');
select throws_ok(format($$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (%s, 'acct_CRE1', 'vinculada')$$, tests.fid('fracc-b')), '23505', null, 'vinculada con cuenta creada falla');
select lives_ok(format($$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (%s, 'acct_VIN1', 'vinculada')$$, tests.fid('fracc-b')), 'vinculada nueva');
select throws_ok(format($$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (%s, 'acct_VIN1', 'creada')$$, tests.fid('fracc-c')), '23505', null, 'creada con cuenta vinculada falla');
select lives_ok(format($$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (%s, 'acct_VIN1', 'vinculada')$$, tests.fid('fracc-c')), 'dos vinculadas iguales en fraccionamientos distintos');
select throws_ok(format($$update public.stripe_cuentas set cuenta_id = 'acct_CRE1' where fraccionamiento_id = %s$$,
  tests.fid('fracc-b')), '23505', null, 'actualizar a cuenta creada ajena falla');

-- Invitaciones: solo el super admin las ve.
insert into public.stripe_invitaciones (fraccionamiento_id, token_hash, expira_at)
  values (tests.fid('fracc-a'), 'hash1', now() + interval '1 day');
select is(tests.probar('admin.a@test.local', 'select count(*)::text from public.stripe_invitaciones'), '0', 'admin no ve invitaciones');
select is(tests.probar('super@test.local', 'select count(*)::text from public.stripe_invitaciones'), '1', 'super admin ve invitaciones');

-- Una sola invitación vigente por fraccionamiento.
select throws_ok(format($$insert into public.stripe_invitaciones (fraccionamiento_id, token_hash, expira_at)
  values (%s, 'hash2', now() + interval '1 day')$$, tests.fid('fracc-a')), '23505', null, 'segunda invitación vigente falla');

-- El administrador no inserta directamente en stripe_cuentas.
select is(tests.probar('admin.a@test.local', format($$insert into public.stripe_cuentas (fraccionamiento_id, cuenta_id, origen)
  values (%s, 'acct_DIR1', 'vinculada')$$, tests.fid('fracc-a'))), '42501', 'admin no inserta directo');

-- RPC: solo service_role.
delete from public.stripe_cuentas;
select is(tests.probar('admin.a@test.local', format($$select public.vincular_cuenta_stripe_admin(%s, 'acct_ADM1', true)::text$$,
  tests.fid('fracc-a'))), '42501', 'administrador no puede llamar la RPC');
select set_config('t.fa', tests.fid('fracc-a')::text, true), set_config('t.fb', tests.fid('fracc-b')::text, true);
set local role service_role;
select lives_ok(format($$select public.vincular_cuenta_stripe_admin(%s, 'acct_ADM1', true)$$, current_setting('t.fa')), 'service_role vincula');
select is((select origen from public.stripe_cuentas where cuenta_id = 'acct_ADM1'), 'vinculada', 'origen vinculada');
select throws_ok(format($$select public.vincular_cuenta_stripe_admin(%s, 'acct_ADM2', false)$$, current_setting('t.fa')), 'P0001',
  'Este fraccionamiento ya tiene una cuenta de Stripe conectada.', 'segunda llamada falla');
select throws_ok(format($$select public.vincular_cuenta_stripe_admin(%s, 'xyz', false)$$, current_setting('t.fb')), '22023', null, 'formato inválido');
reset role;

select * from finish();
rollback;
