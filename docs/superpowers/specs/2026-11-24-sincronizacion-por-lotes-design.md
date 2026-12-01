# Sincronización con access-core por lotes — Diseño

## 1. Intención
Hoy la cola `sincronizaciones_acceso` llama a access-core una vez por tarea. En una carga masiva o al recalcular los permisos de todo un fraccionamiento eso son cientos o miles de llamadas: el límite de la llave (120 por minuto de forma predeterminada) se alcanza varias veces y la `revision` sube cientos de veces, así que los paneles se resincronizan cientos de veces. access-core ya publicó `holders/batch`, `cards/batch` y `controls/batch` (ver `docs/integraciones/access-core-openapi.json`). El objetivo es usarlos dentro de la cola actual.

## 2. Metas, no metas y anti-metas
- **Meta:** agrupar en lotes las tareas que se puedan, sin cambiar cómo se encolan ni las pantallas.
- **Meta:** agrupar las asignaciones de permisos en una sola escritura por permiso.
- **No meta:** PIN y "reconciliar" (la tarea que crea en access-core lo que le falte a un domicilio) siguen una por una.
- **No meta:** usar los filtros `codes` y `rf_codes`. Son para la vista previa de la carga masiva.
- **Anti-meta:**
  - cambiar el resultado final en access-core respecto al de hoy;
  - perder el orden por domicilio;
  - duplicar algo al reintentar;
  - dejar algo huérfano.

## 3. Enfoques
- **A, elegido por el usuario:** lotes dentro de la cola actual, por etapas.
- **B, descartado:** un camino aparte solo para la carga masiva. Duplica la compensación y la idempotencia, y se salta los reintentos de la cola.
- **C, descartado:** también agrupar "reconciliar". Mucha complejidad para poca ganancia; se deja para después.

## 4. Diseño

### 4.1 Separar las operaciones en preparar y aplicar
En `operaciones.ts`, las operaciones que se pueden agrupar se separan en dos pasos. Son `domicilio:crear|actualizar|borrar`, `tarjeta:crear|actualizar|borrar` y `control:crear|actualizar|borrar`.

- **`preparar(ctx, tarea)`** lee los datos locales y devuelve una de estas tres cosas:
  - un **elemento** para el lote: `op`, `id`, `data` y `idempotency_key` = el mismo `tarea.id` (o la misma llave) que usa hoy la llamada individual;
  - **`omitida`**: las salidas tempranas de hoy, como "ya existe" o "el medio no está permitido". La tarea queda en `ok`;
  - un **error**, igual que hoy (por ejemplo, sin salidas configuradas).
- **`aplicarResultado(ctx, tarea, resultado)`** guarda el id externo y compensa igual que hoy:
  - un titular, tarjeta o control recién creado cuya fila local ya no existe se borra en access-core con la llave `…:compensar` (o `…:huerfano` para titulares);
  - para esa compensación se usa el endpoint individual.
- **Las operaciones individuales actuales siguen existiendo**, rearmadas como preparar → llamada individual → aplicar. Así una tarea sola o un reintento produce exactamente la misma llamada que hoy.
- **Sobre los 404:**
  - un 404 en `domicilio:borrar` se trata igual que hoy: la tarea se da por hecha;
  - en el resto de las operaciones, el error de cada elemento del lote se convierte en un `AccessCoreError` con su `status` y `code`, y sigue el camino normal de errores.

### 4.2 Etapas por corrida, por fraccionamiento y con el lease tomado
1. **Titulares:** las tareas de domicilio `crear`, `actualizar` y `borrar` → `holders/batch`. Al terminar, los domicilios creados quedan con titular para las siguientes etapas.
2. **Permisos (`domicilio:asignar`):**
   - leer los domicilios y su `perfil_deseado`;
   - llamar a `listarPerfiles` una sola vez;
   - calcular la lista final de titulares de cada permiso y hacer un solo `PUT …/profiles/{id}/holders` por cada permiso que cambie;
   - guardar `perfil_asignado_id` en cada domicilio;
   - volver a leer `perfil_deseado`: si cambió para algún domicilio, aplicar a ese domicilio la asignación individual actual, con sus reintentos de hasta 3 veces;
   - si un permiso deseado ya no existe, esa tarea falla con `MSG_PERFIL_INEXISTENTE` y no se toca ningún permiso por ella.
3. **Tarjetas** → `cards/batch` y **controles** → `controls/batch`.
4. **Individuales:** `domicilio:reconciliar`, `pin:fijar` y `pin:quitar`, como hoy.

### 4.3 Orden por domicilio
- Se mantienen las reglas de hoy:
  - todo lo de un domicilio espera a que su `crear` esté en `ok` y a que tenga titular;
  - si el domicilio se eliminó, sus tareas se marcan `ok` con `MSG_DOMICILIO_ELIMINADO`;
  - `borrar` no espera nada.
- **Regla nueva:** una tarea entra en una etapa solo si todas las tareas pendientes anteriores de su mismo domicilio (por `created_at`) ya se resolvieron en esta corrida o van en una etapa anterior o en la misma. Si no, espera a la siguiente vuelta.
- **Por qué:** así un `pin:fijar` encolado antes que un `domicilio:borrar` se envía primero, igual que hoy.
- **Cómo se implementa:** el worker repite las etapas en vueltas hasta que una vuelta no avanza o se alcanza el límite.
- Dentro de un lote, los elementos van en orden de `created_at`. access-core los aplica en ese orden.

### 4.4 Tamaño, límites y errores
- **Lotes:** de hasta 200 elementos. Un grupo de **una sola tarea** va por el endpoint individual.
- **`limite`:** el parámetro de `procesarSincronizaciones` pasa a contar **llamadas a access-core**, no tareas. Sigue en 50 por omisión, y cada lote cuenta como una llamada.
- **Lectura de tareas pendientes:** la consulta acotada por `LECTURA_POR_EJECUTADA` sigue igual, pero con tope en 2000 filas.
- **Lease:** se renueva antes de cada lote y cada `RENOVAR_CADA` llamadas individuales.
- **429 del lote completo,** sea `rate_limited` o `batch_in_progress`:
  - todas las tareas del lote se reprograman con `Retry-After` (60 s si no viene);
  - la corrida se detiene, igual que hoy.
- **Otro error del lote completo** (400, 401, 404 o 5xx, o un error de red): cada tarea del lote se trata como si hubiera fallado individualmente con ese error. Cuenta un intento y sigue la escalera de reintentos.
- **`AccessCoreNoConfigurado`:** detiene la corrida, igual que hoy.
- **Resultados por elemento:**
  - `ok: true` → `aplicarResultado` y la tarea queda en `ok`;
  - `ok: false` → el camino de error actual, donde 429 y 5xx se reintentan y lo demás queda en `error`. Un 429 en un solo elemento no detiene la corrida, solo reprograma esa tarea.

### 4.5 Idempotencia
- Cada elemento usa la misma llave que usaría la llamada individual. Como comparten espacio de llaves, cambiar entre lote e individual al reintentar no duplica nada.
- **`PUT` agrupado de permisos:** la llave es `asignar:{perfilId}:{hash de la lista ordenada de titulares}`.
  - Un reintento con la misma lista no se repite.
  - Una lista distinta usa una llave distinta, así que no da `idempotency_mismatch`.

### 4.6 Cliente de access-core
- En `src/lib/access-core/`: `lotesTitulares`, `lotesTarjetas` y `lotesControles`, con los tipos `LoteElemento`, `LoteResultado` y `LoteRespuesta` escritos a mano desde el OpenAPI.
- Validar que `ref` sea único y que cada lote tenga entre 1 y 200 elementos antes de enviarlo.

## 5. Decisiones mías (corregibles)
- 200 elementos por lote, que es el máximo de la API, y el endpoint individual cuando el grupo es de una sola tarea.
- `limite` cuenta llamadas, no tareas.
- Un 429 dentro de un elemento no detiene la corrida; un 429 del lote completo sí.
- La llave de los `PUT` de permisos agrupados usa un hash de la lista de titulares.

## 6. Pruebas
- **Vitest de `worker.ts` y `operaciones.ts` con la API simulada:**
  - las etapas y su orden;
  - el orden por domicilio con un `pin:fijar` antes de un `domicilio:borrar`;
  - resultados parciales;
  - 429 del lote completo y 429 de un solo elemento;
  - compensación cuando la fila local se borró;
  - el grupo de una sola tarea va por el endpoint individual;
  - permisos agrupados con reaplicación;
  - permiso inexistente.
- **Las pruebas actuales de las operaciones individuales siguen pasando sin cambios.**
- **Verificación manual en local:** encolar unos 50 domicilios con tarjeta, control y PIN, y contar las llamadas, que deberían ser alrededor de 60. Esta prueba escribe en la instalación de access-core enlazada en local, así que se hace solo con autorización.
