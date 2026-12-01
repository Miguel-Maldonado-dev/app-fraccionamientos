# Números de acceso desde residentes — Plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development o superpowers:executing-plans. **Modo sin commits:** el usuario hace todos los commits; nunca `git add`, `git rm` ni `git commit`.

**Objetivo:** el teléfono de 10 dígitos de cada residente se vuelve su número de acceso y se sincroniza con access-core. Se quita el alta manual.

**Arquitectura:**
- `telefonos_acceso` queda como reflejo de los residentes;
- la cola `sincronizaciones_acceso` gana la entidad `telefono`, con preparar/aplicar y la etapa `telefonos` (`phones/batch`).

**Stack:** Next.js 16, Supabase local (`supabase migration up --local`, nunca `db reset`; usar `</dev/null` con la CLI), Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-telefonos-acceso-design.md`

## Restricciones globales
- El número debe tener exactamente 10 dígitos (`^\d{10}$`) después de `normalizarTelefono`.
- Máximo 200 elementos por lote (`MAX_LOTE`) y un timeout de 60 s (`TIMEOUT_LOTE_MS`).
- La llave por tarea sigue el patrón de las tarjetas: `${tarea.id}`, más `…:compensar`.
- Un 409 `conflict` va a `error` sin reintentos. 429 y 5xx siguen la escalera de reintentos.
- La API key es solo de servidor. Nunca se usa `NEXT_PUBLIC_`.
- Todo el texto de la UI va en español.

## Enfoque de revisión
1. Si un residente cambia de teléfono dos veces seguidas antes de que corra la cola, no debe quedar vivo ningún número viejo en access-core.
2. Si se borra un domicilio con teléfonos sincronizados, se borran en access-core.
3. Si el tipo de cuota deja de incluir `telefono`, las tareas pendientes se omiten y no fallan.
4. Si el número está repetido en otra casa, el error debe verse en el residente y no debe bloquear su tarjeta ni su control.
5. Un residente con 7 dígitos se guarda sin error y no genera número de acceso.

---

### Task 1: Migración y backfill
**Archivos:**
- Crear `supabase/migrations/20261130090000_telefonos_access_core.sql`
- Regenerar `src/lib/supabase/database.types.ts`

**Pasos:**
- [ ] Agregar `alter table public.telefonos_acceso add column telefono_id uuid`.
- [ ] Rehacer `sincronizaciones_acceso_entidad_check` con `('domicilio','tarjeta','control','pin','telefono')`.
- [ ] Insertar en `telefonos_acceso` el teléfono de cada residente con `telefono ~ '^\d{10}$'` cuyo domicilio tenga `'telefono' = any(medios)` (vía `domicilio_concepto` → `concepto_pago_acceso`), si no existe ya el par (`domicilio_id`, `telefono`).
- [ ] Encolar `('telefono','crear', entidad_id = fila.id)` para cada fila sin `telefono_id` de un fraccionamiento con `instalacion_id`. Usar las mismas columnas que los inserts de tarjetas en `20261112090000_medios_acceso.sql`.
- [ ] Revisar el RPC de borrado de domicilio (`20261123110000_eliminar_domicilio_retorno.sql`). Si devuelve ids externos de tarjetas para encolar borrados, agregar `telefono_id` de la misma forma.
- [ ] Ejecutar `supabase migration up --local </dev/null` y `supabase gen types … --local`.
- **Verificar:** `select count(*) from telefonos_acceso where telefono_id is null` coincide con las tareas `telefono:crear` pendientes.

### Task 2: Cliente de access-core
**Archivos:**
- Crear `src/lib/access-core/telefonos.ts` y `telefonos.test.ts`
- Modificar `tipos.ts`, `lotes.ts`, `lotes.test.ts` e `index.ts`

**Interfaces que produce:**
- `crearTelefono(inst, {number, holder_id, description?}, key) → {id}`
- `editarTelefono(inst, id, {number?, holder_id?, description?}, key)`
- `borrarTelefono(inst, id, key)`
- `loteTelefonos(inst, items)`

**Pruebas:**
- [ ] Probar la ruta, el método y el cuerpo de cada función, al estilo de `controles.test.ts`.
- [ ] Probar que `loteTelefonos` llama a `POST /installations/{id}/phones/batch` con `timeoutMs: TIMEOUT_LOTE_MS`.

### Task 3: Operaciones y etapa en la cola
**Archivos:**
- Modificar `src/features/sincronizacion/operaciones.ts`, `etapas.ts`, `worker.ts` y `test-helpers.ts`, con sus pruebas

**Interfaces:**
- **Usa:** las de la Tarea 2.
- **Produce:** `recursoDe` devuelve `'phones'` para `telefono:*`, y `ETAPAS` incluye `'telefonos'` después de `'controles'`.

**Pasos:**
- [ ] `preparar` para `telefono:crear|actualizar|borrar`:
  - lee la fila y el residente, y arma `data = {number, holder_id, description: nombre ?? ''}`;
  - queda **omitida** si el medio no está permitido o si la fila de `crear` ya no existe;
  - en `borrar`, usa el `telefono_id` guardado en el payload de la tarea.
- [ ] `aplicarResultado`:
  - guarda `telefono_id`;
  - si la fila desapareció, llama a `borrarTelefono(…, \`${clave}:compensar\`)`.
- [ ] Un 409 en un elemento queda como `error` final con el mensaje de access-core.
- [ ] `domicilio:reconciliar` crea los teléfonos del domicilio que no tienen `telefono_id`, con la llave `${tarea.id}:telefono:${fila.id}:crear`.

**Pruebas:**
- [ ] crear y guardar el id;
- [ ] compensar si la fila se borró;
- [ ] 409 sin reintento, sin bloquear la tarjeta del mismo domicilio;
- [ ] medio no permitido → omitida;
- [ ] lote de 3 por `phones/batch` en la etapa `telefonos`;
- [ ] una sola tarea va por el endpoint individual;
- [ ] reconciliar incluye teléfonos.

### Task 4: Reglas locales del residente
**Archivos:**
- Modificar `src/features/residentes/telefono-acceso.ts`, `mutaciones.ts` (crear, editar y borrar residente), `acceso-app.ts` y `schemas.ts`, con sus pruebas

**Interfaz:** `sincronizarTelefonoAcceso(client, input)` conserva su firma y ahora encola tareas.

**Pasos:**
- [ ] Validar con 10 dígitos exactos. Si no los tiene, no se crea fila y el residente se guarda igual.
- [ ] En un cambio de número, borrar la fila anterior y encolar `telefono:borrar` con su `telefono_id` (solo si tiene uno). Después, insertar la nueva y encolar `telefono:crear`. Usar el helper de encolado que ya usan las tarjetas y disparar la sincronización una vez.
- [ ] Llamarla desde las mutaciones de crear, editar y borrar residente. En borrar, usar `telefonoNuevo: null`.
- [ ] Quitar la restricción "solo con app" y el comentario sobre la falta de API.
- [ ] Mostrar en el formulario la ayuda "Para abrir por llamada se necesitan 10 dígitos".

**Pruebas:**
- [ ] el alta de un residente sin app crea la fila y la tarea;
- [ ] un cambio de número dos veces deja una sola fila viva y los borrados encolados (Enfoque de revisión 1);
- [ ] 7 dígitos no crean fila;
- [ ] un medio no habilitado no crea fila;
- [ ] el tope se respeta;
- [ ] borrar un residente borra su número.

### Task 5: Interfaz de "Números de acceso"
**Archivos:**
- Modificar `src/features/accesos/components/accesos-section.tsx` y `accesos-section.test.tsx`, `src/features/accesos/queries.ts` y `mutaciones.ts`
- Borrar `numero-dialog.tsx` y la acción de alta manual si ya no tiene usos

**Pasos:**
- [ ] Quitar "Agregar Número" y `NumeroDialog`.
- [ ] Mostrar en cada número el nombre del residente o "Agregado manualmente", y el estado de sincronización como en las tarjetas.
- [ ] Mostrar el texto de lista vacía del spec.
- [ ] Al eliminar una fila manual, encolar `telefono:borrar`.

**Pruebas:**
- [ ] no hay botón de agregar;
- [ ] se muestra el nombre del residente;
- [ ] una fila manual tiene "Eliminar" y una de residente no.

### Task 6: Verificación
- [ ] Correr `npx vitest run` y `npx tsc --noEmit` sin errores.
- [ ] Actualizar `docs/integraciones/access-core-mapeo.md` con la sección de teléfonos.
- [ ] **Con autorización del usuario:** hacer la prueba manual del spec §6 contra la instalación local, y después limpiar.
