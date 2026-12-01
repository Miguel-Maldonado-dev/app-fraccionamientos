# Sincronización por lotes — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** que la cola `sincronizaciones_acceso` envíe a access-core en lotes las tareas de titulares, tarjetas y controles, y en un solo `PUT` por perfil las asignaciones de permisos.

**Architecture:**
- El cliente nuevo `src/lib/access-core/lotes.ts` llama a los endpoints `/batch`.
- `operaciones.ts` separa cada operación que se puede agrupar en dos pasos: `preparar` (arma el elemento del lote) y `aplicarResultado` (guarda el resultado). Las operaciones individuales de hoy se reconstruyen con esos dos pasos.
- `permisos-lote.ts` agrupa las tareas de `domicilio:asignar`.
- `etapas.ts` reparte en etapas las tareas pendientes y respeta el orden por domicilio. Es una función pura, sin acceso a la base ni a la API.
- `worker.ts` recorre las etapas en vueltas.

**Tech Stack:** Next 16 (server-only), Supabase JS, TypeScript, Vitest.

**Spec:** `docs/superpowers/specs/2026-11-24-sincronizacion-por-lotes-design.md`

## Global Constraints

- **Sin commits:** nunca `git add`, `git rm` ni `git commit`. Los pasos de "Commit" se sustituyen por correr las pruebas.
- **Base de datos:** no hay migraciones ni cambios de esquema.
- **Lotes:**
  - máximo **200** elementos por lote;
  - un grupo de **1** tarea usa el endpoint individual;
  - `ref` = `tarea.id`.
- **Llaves de idempotencia:** cada elemento usa exactamente la misma llave que la llamada individual de hoy (`tarea.id`, o `…:compensar` / `…:huerfano` en las compensaciones).
- **Llave del PUT agrupado de permisos:** `asignar:{perfilId}:{sha256 hex de los holder_ids ordenados y unidos con ","}`.
- **`limite`:** cuenta **llamadas** a access-core; sigue en 50 por omisión y cada lote cuenta como 1.
- **Lectura de tareas pendientes:** `limite × LECTURA_POR_EJECUTADA`, con tope en **2000** filas.
- **Errores:**
  - un 429 del lote completo (`rate_limited` o `batch_in_progress`) reprograma todas las tareas del lote con `Retry-After` (o 60 s si no viene) y detiene la corrida;
  - un 429 en un solo elemento solo reprograma esa tarea y la corrida sigue;
  - otro error del lote completo se trata, en cada tarea del lote, como si esa tarea hubiera fallado sola con ese error.
- **Sin agrupar:** `domicilio:reconciliar`, `pin:fijar` y `pin:quitar` siguen individuales.
- **Comentarios y mensajes:** en español, siguiendo el estilo del código actual.
- **Next:** antes de escribir código de Next, leer lo relevante en `node_modules/next/dist/docs/` (lo pide AGENTS.md).

## Review Focus

1. **Fila local borrada mientras el lote estaba en vuelo:** lo recién creado en access-core se compensa con la llave `:compensar` / `:huerfano`. Prueba en la Tarea 2.
2. **Un `pin:fijar` encolado antes de un `domicilio:borrar` del mismo domicilio:** el PIN se envía antes del borrado. Prueba en la Tarea 4.
3. **Un lote con un elemento `ok:false` 409 y otro `ok:true`:** uno queda en `error` y el otro en `ok`, y la corrida sigue. Prueba en la Tarea 4.
4. **Error de red en el lote completo:** cada tarea suma un intento y queda pendiente con la escalera de reintentos. Prueba en la Tarea 4.
5. **El perfil deseado cambia mientras se aplica la asignación agrupada:** ese domicilio se reaplica con `domicilioAsignar` individual. Prueba en la Tarea 3.

---

### Task 1: Cliente de lotes de access-core

**Files:**
- Create: `src/lib/access-core/lotes.ts`, `src/lib/access-core/lotes.test.ts`
- Modify: `src/lib/access-core/tipos.ts`, `src/lib/access-core/index.ts` (exportar `./lotes`)

**Interfaces:**
- **Produces** (en `tipos.ts`):
  ```ts
  type LoteOp = 'create' | 'update' | 'delete'
  type LoteElemento<D> = { ref: string; op: LoteOp; id?: string; idempotency_key: string; data?: D }
  type LoteResultado =
    | { ref: string; ok: true; id: string; data?: unknown }
    | { ref: string; ok: false; status: number; code: string; message: string }
  type LoteRespuesta = { revision: number; results: LoteResultado[] }
  const MAX_LOTE = 200
  ```
- **Produces** (en `lotes.ts`):
  ```ts
  loteTitulares(instalacionId: string, items: LoteElemento<TitularCrear | TitularEditar>[]): Promise<LoteRespuesta>
  loteTarjetas(instalacionId: string, items: LoteElemento<TarjetaCrear | TarjetaEditar>[]): Promise<LoteRespuesta>
  loteControles(instalacionId: string, items: LoteElemento<ControlCuerpo>[]): Promise<LoteRespuesta>
  ```
  Las rutas son `POST /installations/{id}/holders/batch`, `/cards/batch` y `/controls/batch`. Se llaman con `llamar(..., { cuerpo: { items }, completo: true })`. Antes de enviar, si el lote está vacío, tiene más de `MAX_LOTE` elementos o un `ref` se repite, lanzan `Error('Lote inválido: …')`.

- [ ] **Step 1: Pruebas** en `lotes.test.ts`, siguiendo el estilo de `instalaciones.test.ts` (con `fetch` simulado):
  - `loteTarjetas` hace POST a `https://ac.test/api/v1/installations/i1/cards/batch` con el cuerpo `{items}` y devuelve `{revision, results}` sin desenvolver;
  - lanzan con 0 elementos, con 201 elementos y con `ref` repetido, sin llamar a `fetch`;
  - una respuesta 429 con `code: 'batch_in_progress'` lanza `AccessCoreError` con status 429 y `retryAfter` tomado del encabezado.
- [ ] **Step 2:** `npx vitest run src/lib/access-core/lotes.test.ts` debe **fallar**.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** volver a correrlo: debe pasar.

### Task 2: Preparar y aplicar en `operaciones.ts`

**Files:**
- Modify: `src/features/sincronizacion/operaciones.ts`, `src/features/sincronizacion/test-helpers.ts` (agregar `loteTitulares`, `loteTarjetas` y `loteControles` a `apiFalsa`)
- Test: `src/features/sincronizacion/operaciones.test.ts`

**Interfaces:**
- **Consumes:** los tipos de la Task 1.
- **Produces:**
  ```ts
  type Recurso = 'titulares' | 'tarjetas' | 'controles'
  type Preparada =
    | { tipo: 'elemento'; recurso: Recurso; elemento: LoteElemento<unknown>; estado?: unknown }
    | { tipo: 'omitida' }
  preparar(ctx: Contexto, tarea: Tarea): Promise<Preparada>        // lanza igual que hoy (MSG_SIN_SALIDAS, MSG_SIN_TITULAR…)
  aplicarResultado(ctx: Contexto, tarea: Tarea, p: Extract<Preparada, { tipo: 'elemento' }>, r: LoteResultado): Promise<void>
  recursoDe(tarea: Tarea): Recurso | null                          // null = no se puede agrupar
  resultadoComoError(r: Extract<LoteResultado, { ok: false }>): AccessCoreError
  ```
- **`recursoDe`:**
  - `domicilio:crear|actualizar|borrar` → `'titulares'`;
  - `tarjeta:crear|actualizar|borrar` → `'tarjetas'`;
  - `control:crear|actualizar|borrar` → `'controles'`;
  - cualquier otra operación → `null`.
- **`estado`** guarda lo que `aplicarResultado` necesita después: por ejemplo, los `botones` locales del control o la fila de la tarjeta.
- **`aplicarResultado`:**
  - con `r.ok`, repite lo que hacen hoy las operaciones individuales después de llamar a la API: guardar `titular_id`, `tarjeta_id` o `control_id` y los `boton_id` (estos últimos desde `r.data.buttons`), y compensar si `update` no tocó ninguna fila;
  - con `!r.ok`: en `domicilio:borrar` un 404 no hace nada; en los demás casos lanza `resultadoComoError(r)`.
- **Operaciones individuales:** las 9 operaciones agrupables de `OPERACIONES` quedan como preparar → llamada individual actual → aplicar (convirtiendo la respuesta individual en un `LoteResultado` ok). Así el comportamiento y las llaves no cambian.

- [ ] **Step 1: Pruebas nuevas en `operaciones.test.ts`:**
  - `preparar` de `tarjeta:crear` devuelve `{tipo:'elemento', recurso:'tarjetas', elemento:{ref:t.id, op:'create', idempotency_key:t.id, data:{card_code, holder_id, description}}}`;
  - `preparar` de `tarjeta:crear` con `tarjeta_id` ya puesto devuelve `{tipo:'omitida'}`;
  - `preparar` de `control:actualizar` sin `control_id` devuelve `omitida`;
  - `preparar` de `control:crear` sin salidas configuradas lanza `MSG_SIN_SALIDAS`;
  - `aplicarResultado` de `tarjeta:crear` con `ok` guarda el `tarjeta_id`;
  - `aplicarResultado` de `tarjeta:crear` cuando el update devuelve 0 filas llama a `borrarTarjeta(inst, id, \`${t.id}:compensar\`)`;
  - `aplicarResultado` de `domicilio:crear` sin filas afectadas llama a `borrarTitular(..., \`${t.id}:huerfano\`)`;
  - `aplicarResultado` de `domicilio:borrar` con `ok:false` 404 no lanza;
  - `aplicarResultado` de `tarjeta:borrar` con `ok:false` 409 lanza un `AccessCoreError` con status 409.
- [ ] **Step 2:** correr `operaciones.test.ts`: las pruebas nuevas deben fallar.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npx vitest run src/features/sincronizacion`: pasan las pruebas nuevas **y todas las existentes, sin modificarlas**.

### Task 3: Asignación de permisos agrupada

**Files:**
- Create: `src/features/sincronizacion/permisos-lote.ts`, `permisos-lote.test.ts`
- Modify: `operaciones.ts` (exportar `domicilioAsignar` y `MSG_PERFIL_INEXISTENTE` si hace falta)

**Interfaces:**
- **Produces:**
  ```ts
  asignarEnGrupo(ctx: Contexto, tareas: Tarea[]): Promise<{ llamadas: number; resultados: Map<string, Resultado> }>
  ```
  - Las llaves del mapa son `tarea.id`.
  - `llamadas` cuenta `listarPerfiles` + cada PUT + cada llamada de las reaplicaciones individuales.
  - Nunca lanza por un error de una tarea; sí relanza `AccessCoreNoConfigurado` y los `AccessCoreError` 429.
- **Algoritmo:**
  1. Leer el titular y el `perfil_deseado` de cada domicilio. Si un domicilio no tiene titular, su resultado es error `MSG_SIN_TITULAR`.
  2. Llamar a `listarPerfiles` una sola vez.
  3. Las tareas cuyo perfil deseado no existe (y no es null) dan error `MSG_PERFIL_INEXISTENTE` y no participan.
  4. Para cada perfil, calcular la lista final: los titulares actuales, más los que lo desean, menos los de las tareas válidas que desean otro perfil (o null). PUT solo si la lista cambió, con la llave de Global Constraints.
  5. Si un PUT falla, todas las tareas válidas reciben ese error (salvo un 429, que se relanza).
  6. Si todo salió bien: `update perfil_asignado_id` por domicilio y volver a leer `perfil_deseado`. Las que cambiaron se reaplican con `ejecutar(ctx, tarea)`, que usa `domicilioAsignar` individual.

- [ ] **Step 1: Pruebas:**
  - 3 domicilios que pasan del perfil A al B generan **2 PUT** (B con los 3 agregados; A sin ellos) y 1 `listarPerfiles`;
  - la llave del PUT es `asignar:B:<sha256>` y se repite igual con la misma lista;
  - un perfil cuya lista no cambia no recibe PUT;
  - un deseado inexistente deja esa tarea en error `MSG_PERFIL_INEXISTENTE` y las demás en `ok`;
  - un deseado que cambia después de aplicar provoca una llamada individual de reaplicación;
  - un PUT que responde 500 deja todas las tareas válidas con ese error;
  - un PUT que responde 429 relanza.
- [ ] **Step 2:** deben fallar.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** deben pasar.

### Task 4: Etapas en el worker

**Files:**
- Create: `src/features/sincronizacion/etapas.ts`, `etapas.test.ts`
- Modify: `src/features/sincronizacion/worker.ts`
- Test: `worker.test.ts`

**Interfaces:**
- **Consumes:** `preparar`, `aplicarResultado`, `recursoDe`, `resultadoComoError` y `ejecutar` (Task 2); `asignarEnGrupo` (Task 3); `loteTitulares`, `loteTarjetas`, `loteControles` y `MAX_LOTE` (Task 1).
- **Produces** (`etapas.ts`, función pura):
  ```ts
  type Etapa = 'titulares' | 'permisos' | 'tarjetas' | 'controles' | 'individual'
  etapaDe(t: Tarea): Etapa
  /** Tareas elegibles por etapa en esta vuelta, en orden de created_at. */
  planificarVuelta(tareas: Tarea[], listas: (t: Tarea) => boolean): Map<Etapa, Tarea[]>
  ```
- **Reglas de `planificarVuelta`:**
  - Las etapas se recorren en el orden `titulares → permisos → tarjetas → controles → individual`.
  - `listas(t)` contiene las reglas de bloqueo actuales del worker (domicilio eliminado, `crear` pendiente, domicilio sin titular).
  - Una tarea entra solo si:
    - `listas(t)` es verdadero, **y**
    - toda tarea anterior **del mismo domicilio** que todavía esté pendiente en esta corrida va en una etapa con índice menor o igual al suyo.
  - Las tareas con `domicilio_id` null no tienen restricción de orden.
- **`procesarFraccionamiento`:**
  - Hace vueltas: `planificarVuelta` y luego cada etapa en orden.
    - En titulares, tarjetas y controles: `preparar` de cada tarea (las `omitida` quedan en `ok`, y si `preparar` lanza se sigue el camino de error actual); se arman lotes de hasta `MAX_LOTE`. Un lote de 1 va por `ejecutar` individual; uno más grande va por `loteX` y cada resultado pasa por `aplicarResultado`.
    - En permisos: `asignarEnGrupo` si hay 2 o más tareas; si hay 1, `ejecutar`.
    - En individual: `ejecutar`, como hoy.
  - Después de cada tarea en `ok` se actualizan `conTitular` y `esperandoCrear`, igual que hoy.
  - Termina cuando una vuelta no resuelve ninguna tarea, o cuando `llamadas >= limite`.
  - **Contador de llamadas:**
    - un lote suma 1;
    - `asignarEnGrupo` suma su `llamadas`;
    - una llamada individual suma 1;
    - una tarea `omitida` suma 0.
  - **Lease:** se renueva antes de cada lote y cada `RENOVAR_CADA` llamadas individuales.
  - **Lectura de tareas pendientes:** `Math.min(limite * LECTURA_POR_EJECUTADA, 2000)`.
  - **Errores:** como en Global Constraints. Para cada tarea se reutiliza el camino de error actual (intentos, escalera, `MAX_INTENTOS`), extraído a una función `registrarFallo(ctx, tarea, error, ahora, resumen)`.

- [ ] **Step 1: Pruebas en `etapas.test.ts`:**
  - `pin:fijar` (t1) y luego `domicilio:borrar` (t2) del mismo domicilio: en la vuelta 1, `titulares` **no** incluye a t2 e `individual` incluye a t1;
  - `domicilio:crear`, luego `tarjeta:crear` y luego `control:crear` del mismo domicilio entran los tres en la misma vuelta, en sus etapas;
  - una tarea con `listas` falso no entra, y tampoco las posteriores de su domicilio.
- [ ] **Step 2: Pruebas en `worker.test.ts`:**
  - 3 `tarjeta:crear` de domicilios distintos generan **una** llamada a `loteTarjetas` con 3 elementos y ninguna a `crearTarjeta`; las 3 quedan en `ok`;
  - 1 sola `tarjeta:crear` usa `crearTarjeta`, no el lote;
  - un lote con un resultado `ok:false` 409 y otro `ok:true`: uno queda en `error` y el otro en `ok`, y la corrida sigue;
  - un lote cuyo elemento trae 429 reprograma solo esa tarea y no pone `detenidoPor429`;
  - un `loteTarjetas` que lanza 429 `batch_in_progress` con `Retry-After: 30` reprograma todas las tareas a +30 s y pone `detenidoPor429`;
  - un `loteTarjetas` que lanza un error de red deja cada tarea pendiente con `intentos` 1 y `proximo_intento_at` según la escalera;
  - 250 `tarjeta:crear` generan 2 lotes (200 + 50), y la corrida cuenta 2 llamadas;
  - con `limite: 1` y 2 grupos, solo se envía el primero;
  - en la misma corrida, `domicilio:crear` ×2 seguido de `tarjeta:crear` ×2 de esos domicilios genera `loteTitulares` y después `loteTarjetas`, y las tarjetas llevan el `holder_id` nuevo;
  - `pin:fijar` y luego `domicilio:borrar` del mismo domicilio llaman primero a `fijarPin` y después a `borrarTitular`.
- [ ] **Step 3:** adaptar las pruebas existentes que dependían de "una llamada por tarea" (`renueva el lease…cada 10 tareas`, `respeta el límite…`) a la nueva semántica. Cada cambio debe estar justificado por la spec §4.4.
- [ ] **Step 4:** las pruebas nuevas deben fallar.
- [ ] **Step 5:** implementar.
- [ ] **Step 6:** `npx vitest run src/features/sincronizacion src/lib/access-core`: debe pasar.

### Task 5: Verificación completa

- [ ] **Step 1:** `npx vitest run` debe pasar completo; hoy son 1504 pruebas, más las nuevas.
- [ ] **Step 2:** `npx tsc --noEmit` y `npx eslint src/features/sincronizacion src/lib/access-core` sin errores.
- [ ] **Step 3:** actualizar `docs/integraciones/access-core-mapeo.md` con una sección "Lotes" de 5 a 10 líneas: etapas, límite de 200 y llaves.
- [ ] **Step 4:** no hacer la prueba manual contra access-core. Escribe en la instalación enlazada y necesita autorización del usuario.
