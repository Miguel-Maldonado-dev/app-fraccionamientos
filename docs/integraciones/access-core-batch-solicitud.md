# Solicitud: endpoints de carga por lote en access-core

**Para:** el agente o desarrollador que implementa la API de access-core (`/api/v1`).
**Quién lo pide:** la app de fraccionamientos (WEADMI), que consume la API con una API key de servidor.
**Referencia:** el OpenAPI vigente de access-core. Los recursos, campos y errores de este documento son los mismos que ya existen en los endpoints individuales.

## 1. Contexto y objetivo

Hoy WEADMI sincroniza con access-core una operación a la vez: un `POST`, `PATCH`, `PUT` o `DELETE` por titular, tarjeta o control, cada uno con su encabezado `Idempotency-Key`.

Con la carga masiva de domicilios, residentes, tarjetas y controles, una sola importación puede generar cientos de operaciones. Uno por uno es lento, choca con el límite de peticiones (429) y sube la `revision` de la instalación cientos de veces, lo que dispara cientos de sincronizaciones de paneles.

**Objetivo:** procesar muchas operaciones del mismo recurso en una sola llamada, con un resultado por elemento, y subir la `revision` una sola vez por lote.

## 2. Endpoints nuevos

| Método | Ruta | Recurso |
|---|---|---|
| `POST` | `/installations/{installationId}/holders:batch` | Titulares |
| `POST` | `/installations/{installationId}/cards:batch` | Tarjetas |
| `POST` | `/installations/{installationId}/controls:batch` | Controles |

Si el framework no acepta `:` en la ruta, se puede usar `/batch` como subruta (por ejemplo `/holders/batch`). Hay que documentar en el OpenAPI cuál se eligió.

**Sin cambios:** `PUT /installations/{id}/profiles/{profileId}/holders` ya reemplaza la lista completa de titulares de un permiso, así que ya funciona como lote.

**Autenticación:** la misma API key Bearer que usan los endpoints actuales, con los mismos permisos que la operación individual equivalente.

## 3. Petición

```json
{
  "items": [
    {
      "ref": "4821",
      "op": "create",
      "idempotency_key": "sync-4821-1",
      "data": { "kind": "domicilio", "name": "Calle Roble #10", "address": "…" }
    },
    {
      "ref": "4822",
      "op": "update",
      "id": "6f1c…",
      "idempotency_key": "sync-4822-1",
      "data": { "name": "Calle Roble #12" }
    },
    {
      "ref": "4823",
      "op": "delete",
      "id": "9a7b…",
      "idempotency_key": "sync-4823-1"
    }
  ]
}
```

| Campo | Tipo | Regla |
|---|---|---|
| `items` | arreglo | Entre 1 y **200** elementos. |
| `ref` | string (máx. 64) | Lo define el cliente. Se devuelve sin cambios. Único dentro del lote. |
| `op` | `create` \| `update` \| `delete` | Operación a aplicar. |
| `id` | uuid | Obligatorio en `update` y `delete`. Prohibido en `create`. |
| `idempotency_key` | string (máx. 255) | Obligatorio. Se comporta exactamente como el encabezado `Idempotency-Key` de los endpoints individuales (ver §6). |
| `data` | objeto | En `create` y `update`. Mismo cuerpo que el endpoint individual equivalente. No se envía en `delete`. |

**Cuerpo de `data` por recurso.** Son los mismos esquemas que ya existen:

- **Titulares:** `create` = `{ kind, name, department?, address?, notes? }`; `update` = los mismos campos, todos opcionales (equivale a `PATCH`).
- **Tarjetas:** `create` = `{ card_code, holder_id, description? }`; `update` = como el `PATCH` actual de tarjetas.
- **Controles:** `create` y `update` = `{ holder_id, description?, buttons: [{ id?, button, rf_code?, outputs? }] }`. `update` reemplaza el control completo, igual que el `PUT` actual.

## 4. Respuesta

### Lote procesado: `200 OK`, aunque fallen algunos elementos

```json
{
  "revision": 58,
  "results": [
    { "ref": "4821", "ok": true, "id": "c3d2…", "data": { "…": "objeto creado, igual al del endpoint individual" } },
    { "ref": "4822", "ok": false, "status": 409, "code": "card_code_taken", "message": "La tarjeta 123456 ya existe" },
    { "ref": "4823", "ok": false, "status": 404, "code": "not_found", "message": "Titular no encontrado" }
  ]
}
```

- `results` tiene **un elemento por cada `item`**, en el mismo orden y con el mismo `ref`.
- **Si `ok: true`:**
  - `id` es el id del recurso. En `create` es el id nuevo; en `update` y `delete`, el mismo que se envió.
  - `data` es opcional y trae el objeto resultante, como lo devuelve el endpoint individual.
- **Si `ok: false`:** `status`, `code` y `message` son **exactamente los que devolvería el endpoint individual** para esa operación. Por ejemplo:
  - 400 o 422 si el cuerpo no es válido;
  - 404 si no existe;
  - 409 si hay conflicto o duplicado.
- **`revision`** es la revisión de la instalación al terminar el lote. Si al menos un elemento cambió algo, se incrementa **una sola vez**. Si ninguno cambió nada, se queda igual.

### Errores del lote completo

En estos casos no se procesa ningún elemento:

| Status | Cuándo | Cuerpo |
|---|---|---|
| `400` | JSON inválido, `items` vacío o con más de 200 elementos, `ref` repetido, falta `idempotency_key`, `op` desconocida | `{ "code": "invalid_batch", "message": "…" }` |
| `401` / `403` | API key inválida o sin permiso | Igual que hoy |
| `404` | La instalación no existe | Igual que hoy |
| `429` | Límite de peticiones | Igual que hoy, con `Retry-After` |
| `5xx` | Error interno antes de procesar | Igual que hoy |

Usar el mismo formato de error que ya tiene la API: `{ "code": string, "message": string }`.

## 5. Semántica de procesamiento

1. **Éxito parcial.** Cada elemento se aplica por separado. Si uno falla, no se revierten los demás.
2. **Orden.** Los elementos se procesan en el orden en que llegan. Si un mismo `id` aparece dos veces, el resultado debe ser el mismo que si se hubieran hecho dos llamadas individuales seguidas.
3. **Sin referencias entre elementos de un mismo lote.** Un `create` de tarjeta o de control trae un `holder_id` que ya existe. WEADMI manda primero el lote de titulares, guarda sus ids y después manda los de tarjetas y controles.
4. **Una sola revisión y una sola notificación a paneles por lote**, no una por elemento.
5. **Errores internos dentro de un elemento.** Si falla uno solo por un error inesperado, se reporta en su resultado (`ok: false, status: 500, code: "internal_error"`) y los demás siguen. El `5xx` del lote completo se reserva para fallas que impiden procesar el lote.
6. **Tiempo.** Un lote de 200 elementos debe terminar dentro del tiempo máximo de la plataforma donde corre la API. Si no cabe, hay que bajar el máximo de elementos y documentar el nuevo límite. No se debe responder antes de terminar el procesamiento.

## 6. Idempotencia por elemento

Es el punto más importante: WEADMI reintenta lotes completos cuando hay errores de red, 429 o 5xx.

- La `idempotency_key` de cada elemento se registra igual que la del encabezado `Idempotency-Key` actual, **con el mismo espacio de llaves**. Una operación hecha antes por el endpoint individual con la llave `X` no se repite si después llega en un lote con la llave `X`, y al revés.
- **Si la llave ya se usó con el mismo contenido:** no se vuelve a aplicar. Se devuelve el resultado original, con su `id`.
- **Si la llave ya se usó con otro contenido:** se responde con el mismo error que da hoy el endpoint individual en ese caso, como resultado de ese elemento.
- Las llaves se guardan al menos el mismo tiempo que hoy.

## 7. Opcional: buscar tarjetas y controles por código

Sirve para que la vista previa de la carga masiva avise de códigos que ya existen antes de guardar nada.

```
GET /installations/{installationId}/cards?codes=123456,789012
GET /installations/{installationId}/controls?rf_codes=1001,1002
```

- Máximo 200 códigos por consulta.
- Devuelve `{ "data": [...] }` con el mismo esquema del listado actual, filtrado a esos códigos.
- Si no hay coincidencias, devuelve una lista vacía (no 404).

## 8. Fuera de alcance

- Lotes asíncronos (devolver un id para consultar el resultado después).
- Recibir archivos CSV o Excel. La validación y la vista previa las hace WEADMI.
- Transacción de "todo o nada" para el lote completo.
- Lotes que mezclen distintos recursos en una sola llamada.

## 9. Criterios de aceptación (pruebas)

1. Un lote de 3 `create` válidos regresa `200`, 3 resultados `ok: true` con ids nuevos y una `revision` que subió **exactamente 1**.
2. Un lote con 2 elementos válidos y 1 tarjeta duplicada regresa `200`: 2 `ok: true` y 1 `ok: false` con el mismo `status` y `code` que da el `POST` individual. Las 2 válidas sí quedan guardadas.
3. Repetir el mismo lote (mismas llaves) no crea duplicados, devuelve los mismos ids y no sube la `revision`.
4. Una llave usada antes en el endpoint individual, enviada después en un lote, no vuelve a aplicar la operación.
5. `items` vacío, 201 elementos o `ref` repetido regresan `400 invalid_batch` sin cambiar nada.
6. `update` o `delete` sin `id`, o `create` con `id`, fallan solo en ese elemento y regresan `400`.
7. `delete` de un id inexistente falla solo en ese elemento y regresa `404`.
8. Los resultados vienen en el mismo orden que los `items` y con el mismo `ref`.
9. Un lote que mezcla `create`, `update` y `delete` del mismo recurso queda igual que si esas llamadas se hubieran hecho una por una.
10. Los paneles reciben una sola notificación de cambio por lote.
11. El OpenAPI se actualiza con los endpoints nuevos, sus esquemas y el límite de elementos.

## 10. Qué hará WEADMI con esto (para contexto)

- Agrupará las tareas pendientes de su cola por recurso y las mandará en bloques de hasta 200 elementos.
  - `ref` será el id de la tarea.
  - `idempotency_key` será la misma llave que ya usa cada tarea.
- Con cada resultado:
  - si `ok`, guardará el `id`;
  - si es 429 o 5xx, reintentará solo ese elemento;
  - cualquier otro error lo marcará en la tarea.
- Seguirá usando los endpoints individuales para operaciones sueltas. Los dos caminos deben convivir.
