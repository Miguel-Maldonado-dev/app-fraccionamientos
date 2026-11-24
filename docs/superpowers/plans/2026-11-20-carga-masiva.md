# Carga masiva — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Pestaña "Carga masiva" en la consola del super admin para importar (con vista previa) y exportar domicilios+residente principal, tarjetas y controles, crear cuentas con contraseña temporal y entregar credenciales; cambio de contraseña obligatorio en la app para esas cuentas.

**Architecture:** Módulo puro `src/features/carga-masiva/` que lee archivos y valida filas contra un "snapshot" del fraccionamiento; server actions (super admin) para previsualizar y ejecutar por bloques reutilizando las mutaciones de la consola; UI cliente que conduce bloques y genera credenciales/exportaciones en el navegador; marca `debe_cambiar_password` respetada por `/api/app/*` y la app móvil.

**Tech Stack:** Next.js 16 server actions, Supabase (auth admin API, RLS, pgTAP), exceljs 4.4.0, jspdf + autotable, vitest + RTL, Expo + jest-expo.

**Spec:** docs/superpowers/specs/2026-11-20-carga-masiva-design.md

## Global Constraints

- Encabezados: domicilios `direccion, residente, telefono, tipo_cuota, fecha_alta, observaciones`; tarjetas `direccion, tarjeta, descripcion`; controles `direccion, boton1, boton2, boton3, boton4, descripcion`. Comparación sin distinguir mayúsculas/acentos; Excel = primera hoja.
- `direccion` normalizada (trim + mayúsculas) y obligatoria; `telefono` 10 dígitos (normalización existente de la web) y requiere `residente`; `tarjeta` decimal 0–4294967295; botones = códigos RF decimales, ≥1; `fecha_alta` AAAA-MM-DD, DD/MM/AAAA o fecha Excel, vacía ⇒ hoy.
- Estados de fila: `crear | omitir | error` (+ `advertencias`). Domicilio existente ⇒ omitir + advertencia "Domicilio existente: revisar manualmente". Tarjeta con número existente en el fraccionamiento ⇒ omitir. Control con mismos códigos en el domicilio ⇒ omitir. Duplicado dentro del archivo ⇒ error.
- Contraseña temporal: 10 caracteres de `ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789` con `crypto.getRandomValues`. Teléfono con cuenta existente ⇒ vincular, credencial "Cuenta existente, usa su contraseña actual". Mismo teléfono repetido en el archivo ⇒ válido; filas siguientes "Misma cuenta que <dirección>".
- Solo super admin (`requireSuperAdmin`). Bloques de 50 filas. Límites: 5 MB y 5,000 filas.
- Nunca guardar contraseñas temporales. Cuentas creadas por la carga quedan con `debe_cambiar_password`; app bloquea hasta cambiarla (mínimo 8, distinta de la temporal); `/api/app/*` ⇒ 403 `{ error: 'Debes cambiar tu contraseña', codigo: 'cambiar_password' }`.
- Repo style (comillas simples, sin `;`, ancho 120). Dependencias con versión exacta. Supabase solo local, CLI con `</dev/null`. Nunca `git add`/commit.

## Review Focus

1. CSV con BOM, separador `;` o `,`, y celdas entre comillas con comas ⇒ se leen bien — prueba en Task 1.
2. Excel con teléfono como número (6141234567 → 6141234567, sin `.0` ni notación científica) y tarjeta como número grande ⇒ texto correcto — prueba en Task 1.
3. Archivo sin la columna `direccion` o con encabezados desconocidos ⇒ error claro de archivo, sin filas — prueba en Task 1.
4. Bloque que falla después de crear la cuenta ⇒ fila marcada "Cuenta creada sin credencial: restablecer contraseña desde el detalle del domicilio" — prueba en Task 2.
5. Usuario con `debe_cambiar_password` llama `/api/app/domicilios/{id}/aperturas` ⇒ 403 cambiar_password y no abre — prueba en Task 3.

---

### Task 1: Lectura y validación (módulo puro)

**Files:** Create `src/features/carga-masiva/{archivo.ts,validar.ts,plantillas.ts,tipos.ts}` (+ tests). Optional exact-version CSV dependency only if a hand parser can't meet Review Focus 1.

**Interfaces (Produces):**
- `type TipoCarga = 'domicilios' | 'tarjetas' | 'controles'`
- `leerArchivo(nombre: string, datos: ArrayBuffer, tipo: TipoCarga): Promise<{ ok: true; filas: Record<string, string>[] } | { ok: false; error: string }>` (headers normalized to the canonical names; values trimmed strings; numbers rendered without decimals/exponent).
- `type Snapshot = { direcciones: Map<string, number>; tiposCuota: Map<string, number>; tarjetas: Set<string>; controles: Map<number, string[]>; telefonosConCuenta: Set<string> }` (keys normalized; `controles` value = sorted rf codes joined by `,` per control).
- `type FilaPrevia = { fila: number; estado: 'crear' | 'omitir' | 'error'; motivo?: string; advertencias: string[]; datos: DatosDomicilio | DatosTarjeta | DatosControl }` with `DatosDomicilio = { direccion: string; residente: string | null; telefono: string | null; tipoCuotaId: number | null; fechaAlta: string; observaciones: string | null }`, `DatosTarjeta = { direccion: string; domicilioId: number | null; numero: string; descripcion: string | null }`, `DatosControl = { direccion: string; domicilioId: number | null; botones: { boton: 0|1|2|3; rf_code: number }[]; descripcion: string | null }`.
- `validar(tipo: TipoCarga, filas: Record<string,string>[], snap: Snapshot, hoy: string): FilaPrevia[]`.
- `plantilla(tipo: TipoCarga): Promise<ArrayBuffer>` (xlsx with headers + one example row).

- [ ] Tests: Review Focus 1–3; each rule in Global Constraints (missing direccion, bad phone, phone without residente, unknown tipo_cuota, bad fecha, tarjeta out of range, control with 0 buttons, duplicates in file, existing ⇒ omitir+advertencia, existing account ⇒ advertencia "Cuenta existente: se vinculará", repeated phone ⇒ second row advertencia "Misma cuenta que <dirección>"); >5,000 rows ⇒ error.
- [ ] Implement; vitest/tsc/eslint green.

### Task 2: Server actions (previsualizar, ejecutar, exportar datos)

**Files:** Create `src/features/carga-masiva/actions.ts` (+test), `src/features/carga-masiva/snapshot.ts`, `src/features/carga-masiva/password.ts` (+test). Reuse existing console mutations in `src/features/domicilios`, `src/features/residentes` (account creation/link, e.g. `obtenerOCrearCuenta`), `src/features/tarjetas`/`controles`.

**Interfaces:**
- `previsualizarCarga(fraccionamientoId: number, tipo: TipoCarga, form: FormData /* archivo */): Promise<ActionResult<{ filas: FilaPrevia[]; resumen: { crear: number; omitir: number; error: number } }>>`
- `ejecutarBloque(fraccionamientoId: number, tipo: TipoCarga, filas: FilaPrevia[]): Promise<ActionResult<{ resultados: ResultadoFila[] }>>` where `ResultadoFila = { fila: number; estado: 'creado' | 'omitido' | 'error'; motivo?: string; advertencias: string[]; credencial?: { direccion: string; residente: string; usuario: string; password: string | null; nota?: string } }`. Re-validates against a fresh snapshot; creates domicilio (+concepto, +encolar), residente principal, account with `generarPassword()` and marca `debe_cambiar_password` (only for newly created accounts), tarjetas, controles; triggers sync once per block.
- `datosExportacion(fraccionamientoId: number, tipo: TipoCarga): Promise<ActionResult<{ filas: Record<string, string>[] }>>` (same canonical columns; domicilios include first principal resident + phone).
- `generarPassword(): string` per Global Constraints.

- [ ] Tests: non super admin ⇒ error without DB writes; preview returns statuses from validar; ejecutar creates and returns credencial for new account with password and marks flag; existing account ⇒ password null + nota; row failing after account creation ⇒ Review Focus 4 motivo; sync triggered once per block; generarPassword alphabet/length.
- [ ] Implement; full vitest/tsc/eslint green.

### Task 3: Cambio obligatorio de contraseña

**Files:** Migration `supabase/migrations/20261120090000_debe_cambiar_password.sql` if storing in a table (else app_metadata via admin API, documented in report) + pgTAP; `src/lib/app-auth.ts` (gate), new `src/app/api/app/password/route.ts` (POST `{ password }`: validates ≥8 and different from current via re-auth or app-level check, updates auth password, clears flag) (+tests); `docs/integraciones/api-app-movil.md`; mobile: `mobile/app/cambiar-password.tsx` (+test), session/layout redirect when `/api/app/me` or any call returns `codigo: 'cambiar_password'`, `mobile/src/lib/api.ts`.

**Interfaces:** `autenticarResidente` returns 403 `{ error: 'Debes cambiar tu contraseña', codigo: 'cambiar_password' }` when flagged, except for `POST /api/app/password`. Consumes from Task 2: flag set on account creation (coordinate name in report).

- [ ] Tests: Review Focus 5; password endpoint clears flag and rejects <8 or same as temporal; mobile: flagged login shows "Crea tu contraseña" and blocks tabs until saved; cuenta sin marca entra normal.
- [ ] Implement; web vitest/tsc; mobile jest/tsc; pgTAP if migration.

### Task 4: UI consola — pestaña "Carga masiva"

**Files:** `src/features/fraccionamientos/tabs.ts` (+ `'carga'` → "Carga masiva"), `src/app/admin/fraccionamientos/[id]/page.tsx`, create `src/features/carga-masiva/components/{carga-masiva-tab,bloque-carga,vista-previa,credenciales}.tsx` and `src/features/carga-masiva/export/{credenciales,datos}.ts` (+ tests).

- [ ] Per tipo: "Descargar plantilla", file input (.xlsx/.csv), preview table (fila, estado badge, motivo/advertencias, datos clave) with summary "N a crear · N omitidas · N con error", "Descargar errores" (CSV), "Confirmar importación" ⇒ sequential `ejecutarBloque` of 50 with progress "Importando… X de Y", final summary; domicilios: credentials download Excel + PDF (columns Domicilio · Residente · Usuario · Contraseña temporal; PDF with logo via `src/lib/logo-pdf.ts`, fraccionamiento, fecha, aviso exacto "Contraseñas temporales: el residente debe cambiarla al iniciar sesión en la app. Este documento es confidencial.", página X de Y) and on-screen warning "Descarga el archivo ahora; las contraseñas no se pueden volver a consultar."; "Exportar (Excel/CSV)" via `datosExportacion`, file name `carga-<tipo>-<fraccionamiento>-<fecha>`. Text: "Carga primero los domicilios; las tarjetas y los controles necesitan que el domicilio exista."
- [ ] Tests: preview rendering & summary; confirm runs blocks in order with progress; credentials file built with passwords and notes; error CSV; export calls; only crear rows sent.
- [ ] Load `frontend-design` and `vercel-react-best-practices`; server components never pass functions/icons to client components; exceljs/jspdf via `import()`. Full vitest/tsc/eslint green.
