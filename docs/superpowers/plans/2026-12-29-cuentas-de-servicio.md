# Cuentas de servicio — plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans, tarea por tarea. Los pasos usan casillas (`- [ ]`). **Modo sin commits:** nunca `git add`, `git rm` ni `git commit`; donde un paso diga "commit", registra el avance en el ledger. Supabase solo local: `supabase migration up --local </dev/null` y `supabase test db --local </dev/null`; nunca `db reset` ni `--linked`. Regenera tipos con `supabase gen types typescript --local > src/lib/supabase/database.types.ts`. Antes de tocar rutas o acciones lee `node_modules/next/dist/docs`. Los archivos `'use server'` solo exportan funciones async. Interfaz en español. **No toques `mobile/`.**

**Goal:** Cuentas de servicio: domicilios marcados `es_servicio`, con perfil de acceso propio, fuera de toda la cobranza, creados por admin o super admin, sin cambiar la app móvil.

**Architecture:** Dos columnas en `domicilios` (`es_servicio`, `perfil_servicio_id`/`perfil_servicio_nombre`). La morosidad, el perfil deseado y los medios permitidos se resuelven en SQL con ramas para servicio; una función nueva `public.medios_domicilio` centraliza los medios que hoy se leen de `concepto_pago_acceso` en SQL y en TypeScript. Lo financiero filtra `es_servicio = false`; triggers impiden cuotas, tipos de cuota y pagos.

**Tech Stack:** Postgres/Supabase (pgTAP), Next.js 16 (server actions), Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-29-cuentas-de-servicio-design.md`

## Global Constraints

- Migraciones nuevas con prefijo `20261229090000_` en adelante; nunca editar migraciones aplicadas. Funciones redefinidas parten de su **última** definición (búscala con `grep -l`).
- Funciones con `set search_path = ''` y nombres calificados; RLS por `fraccionamiento_id` como el resto.
- Botón exacto: **"Crear cuenta de servicio"**. Etiqueta en listas: **"Servicio"**. Filtro: **"Cuentas de servicio"**.
- Crear: administrador del fraccionamiento y super admin. Ver: administrador y super admin.
- `es_servicio` inmutable tras insertar. Sin conversión domicilio ↔ servicio.
- El nombre de la cuenta se guarda en `direccion`; `fecha_alta` = hoy.
- Sin perfiles disponibles (sin panel configurado) → botón deshabilitado con el motivo "Configura el panel de acceso para crear cuentas de servicio".
- La API `/api/app/*` no cambia de contrato. Aperturas y reporte de accesos sí incluyen cuentas de servicio.
- Verificación final: `supabase test db --local`, `npm test`, `npx tsc --noEmit`, `npm run lint`.

## Review Focus

1. Una función o vista financiera que lea `domicilios` y no filtre `es_servicio` (conteos, % morosidad, por cobrar). Esperado: la cuenta nunca aparece en cifras.
2. Un medio (tarjeta/teléfono/PIN/QR) que en TypeScript siga leyendo `concepto_pago_acceso` directo y rechace la cuenta de servicio. Esperado: todos usan `medios_domicilio`.
3. Cambio de perfil en una cuenta con medios ya sincronizados. Esperado: se encola recálculo de permisos igual que al cambiar el tipo de cuota de un domicilio.
4. Domicilio normal sin tipo de cuota. Esperado: comportamiento idéntico al actual (sin perfil, sin medios).
5. Admin del fraccionamiento A intentando crear/ver cuentas de servicio de B. Esperado: RLS lo impide.

---

### Task 1: Esquema, reglas y acceso en base de datos

**Files:**
- Create: `supabase/migrations/20261229090000_cuentas_servicio.sql`
- Test: `supabase/tests/database/124-cuentas-servicio.test.sql`

**Interfaces:**
- Produces: columnas `domicilios.es_servicio boolean not null default false`, `domicilios.perfil_servicio_id uuid`, `domicilios.perfil_servicio_nombre text`; función `public.medios_domicilio(p_domicilio_id bigint) returns public.medio_acceso[]` (security invoker, stable, grant a `authenticated, service_role`); `private.es_moroso`, `private.moroso_efectivo` y `public.perfil_deseado` con rama de servicio.

- [ ] **Step 1: Escribe la prueba** con `tests.crear_escenario()` y `tests.crear_datos_negocio()`, insertando una cuenta de servicio en `fracc-a` (`es_servicio = true`, `perfil_servicio_id = '00000000-0000-0000-0000-0000000000aa'`, `perfil_servicio_nombre = 'Servicio'`). Aserciones:
  - `has_column` para las tres columnas; `col_default_is(... 'es_servicio', 'false')`.
  - `throws_ok` al insertar `es_servicio = true` sin perfil (`23514`) y `es_servicio = false` con perfil (`23514`).
  - `throws_ok` al hacer `update ... set es_servicio = false` sobre la cuenta (mensaje `es_servicio no se puede cambiar`).
  - `throws_ok` al insertar en `domicilio_concepto`, `cuotas` y `pagos` para la cuenta (mensaje `cuenta de servicio sin cobranza`).
  - `is(private.es_moroso(id), false)` y `is(private.moroso_efectivo(id), false)` para la cuenta.
  - `is(public.perfil_deseado(id), '00000000-...aa'::uuid)`; con `acceso_forzado = 'inactivo'` devuelve `null` (sin perfil moroso → sin acceso).
  - `is(public.medios_domicilio(id), <medios de fraccionamiento_medios de fracc-a>)` = `'{tarjeta,telefono}'`; para el domicilio normal de `crear_datos_negocio` devuelve sus `cpa.medios`; para un domicilio normal sin tipo de cuota devuelve `'{}'`.
  - `tests.probar('admin.a@test.local', insert cuenta de servicio en fracc-a)` funciona; en `fracc-b` da `42501`.
- [ ] **Step 2:** Corre `supabase test db --local </dev/null`. Esperado: 124 falla (columnas inexistentes).
- [ ] **Step 3: Implementa la migración.** Checks: `es_servicio = (perfil_servicio_id is not null)`. Trigger `before update` que rechaza cambiar `es_servicio`. Triggers `before insert` en `domicilio_concepto`, `cuotas`, `pagos` (y `pagos_extra` si liga domicilio) con `raise exception 'cuenta de servicio sin cobranza'`. `es_moroso`/`moroso_efectivo`: `false` si `es_servicio`. `perfil_deseado`: para servicio, `case acceso_forzado when 'inactivo' then null else perfil_servicio_id end`. `medios_domicilio`: servicio → `array_agg(medio)` de `fraccionamiento_medios`; normal → `cpa.medios` vía `domicilio_concepto`; sin tipo → `'{}'`.
- [ ] **Step 4:** `supabase migration up --local </dev/null && supabase test db --local </dev/null`. Esperado: todo pasa.
- [ ] **Step 5:** Registra avance (sin commit).

### Task 2: Medios centralizados en SQL

**Files:**
- Create: `supabase/migrations/20261229090100_medios_domicilio_en_funciones.sql`
- Test: `supabase/tests/database/125-cuentas-servicio-medios.test.sql`

**Interfaces:**
- Consumes: `public.medios_domicilio` (Task 1).
- Produces: `domicilios_info` con columnas nuevas `es_servicio boolean`, `perfil_servicio_nombre text`; las funciones que hoy usan `cpa.medios` para un domicilio pasan a `public.medios_domicilio(d.id)`.

- [ ] **Step 1: Prueba** sobre la cuenta de servicio de `fracc-a`:
  - `public.estado_app_domicilio(id)` devuelve acceso permitido y sin adeudo (mismas claves que para un domicilio al corriente).
  - Insertar teléfono, tarjeta y PIN para la cuenta funciona (`lives_ok`); `fn_proteger_medio_en_uso` y la validación de PIN no la rechazan.
  - `select es_servicio from public.domicilios_info where id = ...` = `true`.
  - El domicilio normal conserva exactamente el resultado previo de `estado_app_domicilio` (compara contra un valor fijo).
- [ ] **Step 2:** Corre las pruebas; 125 falla.
- [ ] **Step 3:** Redefine desde su última versión, reemplazando la lectura de `cpa.medios` por `public.medios_domicilio(...)`: `estado_app_domicilio`, la validación de PIN (`20261125100000_pin_desde_app.sql`), `recalcular_permisos_acceso` / teléfonos (`20261130090000_telefonos_access_core.sql`), `fn_proteger_medio_en_uso`, `tarea_sincronizacion_valida`, y la vista `domicilios_info` (agrega las dos columnas al final). Busca cualquier otra con `grep -n "cpa.medios" supabase/migrations/*.sql` y trátala igual.
- [ ] **Step 4:** `migration up` + `test db`. Todo pasa.
- [ ] **Step 5:** Registra avance.

### Task 3: Exclusión financiera

**Files:**
- Create: `supabase/migrations/20261229090200_cuentas_servicio_fuera_de_cobranza.sql`
- Test: `supabase/tests/database/126-cuentas-servicio-cobranza.test.sql`

- [ ] **Step 1: Prueba**, con la cuenta de servicio creada en `fracc-a`, comparando cada resultado con el que había antes de crearla (guárdalo en `set_config` antes del insert):
  - `public.generar_cuotas` / `cobranza_generar_cuotas` no crean filas en `cuotas` para la cuenta.
  - `resumen_domicilios`, `resumen_cuotas_periodo`, `resumen_pagos`, `cobranza_resumen`, `resumen_financiero_completo`, `reporte_pagos_detalle`, `reporte_pagos_en_linea`: totales y conteos iguales al valor previo.
  - `reporte_accesos_admin` **sí** incluye la cuenta.
- [ ] **Step 2:** Corre; 126 falla al menos en `resumen_domicilios`.
- [ ] **Step 3:** Redefine cada una con `and not d.es_servicio` (o `where not es_servicio`). Audita con `grep -ln "public.domicilios" supabase/migrations/*.sql` toda función/vista financiera restante y aplica lo mismo; anota en el ledger la lista final.
- [ ] **Step 4:** `migration up` + `test db`. Todo pasa. Regenera tipos.
- [ ] **Step 5:** Registra avance.

### Task 4: Medios en TypeScript vía `medios_domicilio`

**Files:**
- Create: `src/features/domicilios/medios-domicilio.ts`, `src/features/domicilios/medios-domicilio.test.ts`
- Modify: `src/features/residentes/telefono-acceso.ts:155-175`, `src/features/qr/servicio.ts:55-80`, `src/features/sincronizacion/operaciones.ts:60-70`, `src/features/domicilios/queries.ts:140-160`

**Interfaces:**
- Produces: `mediosDeDomicilio(supabase: SupabaseClient<Database>, domicilioId: number): Promise<MedioAcceso[]>` — llama `rpc('medios_domicilio', { p_domicilio_id })`, lanza en error, `[]` si null.

- [ ] **Step 1:** Prueba unitaria con cliente simulado: devuelve el arreglo del rpc; `[]` con `data: null`; lanza con `error`.
- [ ] **Step 2:** `npx vitest run src/features/domicilios/medios-domicilio.test.ts` — falla.
- [ ] **Step 3:** Implementa y reemplaza las cuatro lecturas directas de `domicilio_concepto`→`concepto_pago_acceso.medios`. Ajusta los tests existentes de esos módulos para simular el rpc en lugar de las dos consultas.
- [ ] **Step 4:** `npm test` y `npx tsc --noEmit` pasan.
- [ ] **Step 5:** Registra avance.

### Task 5: Crear cuenta de servicio

**Files:**
- Create: `src/features/domicilios/components/crear-cuenta-servicio-dialog.tsx` (+ `.test.tsx`)
- Modify: `src/features/domicilios/schemas.ts`, `actions.ts`, `mutaciones.ts` (+ tests), `src/app/(app)/domicilios/page.tsx`, `src/app/admin/fraccionamientos/[id]/page.tsx`

**Interfaces:**
- Consumes: `listarPerfilesDe(instalacionId): Promise<PerfilOpcion[] | null>` (`src/features/catalogos/access-core.ts`).
- Produces: `cuentaServicioSchema` (`nombre` 1–120 recortado, `perfilId` uuid, `perfilNombre` 1–120); acción `crearCuentaServicio(input, fraccionamientoId?)` → `{ ok: true, id } | { ok: false, error }`; mutación que inserta en `domicilios` con `es_servicio: true`, `direccion: nombre`, `fecha_alta: hoy`.

- [ ] **Step 1: Pruebas.** Esquema rechaza nombre vacío y perfil no uuid. Acción: residente o vigilancia → error de permiso; admin → inserta con los campos exactos; super admin con `fraccionamientoId` → inserta en ese fraccionamiento; dirección duplicada → mensaje "Ya existe un domicilio o cuenta con ese nombre". Diálogo: con `perfiles=[]` o `null` el botón "Crear cuenta de servicio" está deshabilitado y muestra el motivo exacto; con perfiles, enviar llama la acción con `perfilNombre` del elegido.
- [ ] **Step 2:** Corre esas pruebas; fallan.
- [ ] **Step 3:** Implementa siguiendo `add-domicilio-dialog.tsx`. Coloca el botón junto a "Agregar domicilio" en Domicilios (solo administrador) y en la consola del fraccionamiento (super admin). Perfiles con `listarPerfilesDe` del `instalacion_id` del fraccionamiento.
- [ ] **Step 4:** `npm test`, `tsc` pasan.
- [ ] **Step 5:** Registra avance.

### Task 6: Lista, ficha y vigilancia

**Files:**
- Modify: `src/features/domicilios/components/domicilios-table.tsx`, `domicilios-filters.ts`, `domicilio-info-card.tsx`, `src/app/(app)/domicilios/[id]/page.tsx`, `src/app/admin/fraccionamientos/[id]/domicilios/[domicilioId]/page.tsx`, `src/features/domicilios/vigilancia.ts`, `queries.ts`, `actions.ts`/`mutaciones.ts` (+ tests de cada uno)

**Interfaces:**
- Consumes: `domicilios_info.es_servicio`, `perfil_servicio_nombre` (Task 2).
- Produces: acción `cambiarPerfilServicio(domicilioId, perfilId, perfilNombre)` que actualiza el perfil y encola el recálculo de permisos con el mismo mecanismo que el cambio de tipo de cuota.

- [ ] **Step 1: Pruebas.**
  - Tabla: fila con `es_servicio` muestra la etiqueta "Servicio"; filtro "Cuentas de servicio" deja solo esas.
  - Ficha de cuenta de servicio: no renderiza tipo de cuota, cuotas ni pagos; muestra el perfil y permite cambiarlo; conserva residentes, medios, acceso forzado y eliminar. Ficha de domicilio normal sin cambios.
  - `cambiarPerfilServicio`: rechaza domicilios normales; en cuenta de servicio actualiza y encola recálculo.
  - Vigilancia: las listas de cobranza/morosos no incluyen cuentas de servicio; la búsqueda de accesos sí, con etiqueta "Servicio".
  - Editar domicilio sobre una cuenta de servicio no ofrece tipo de cuota.
- [ ] **Step 2:** Corre; fallan.
- [ ] **Step 3:** Implementa.
- [ ] **Step 4:** Verificación final completa (Global Constraints). Todo pasa.
- [ ] **Step 5:** Registra avance y entrega el mensaje de commit al usuario.
