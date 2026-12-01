# Mapeo WEADMI ↔ access-core

Resumen de cómo se representa cada elemento de WEADMI en access-core. El diseño completo está en `docs/superpowers/specs/2026-11-11-medios-acceso-access-core-design.md`; la API, en `access-core-openapi.json`.

| WEADMI | access-core | Notas |
| --- | --- | --- |
| Fraccionamiento | Instalación (`installationId`) | Se vincula con `fraccionamientos.instalacion_id`. |
| Domicilio | Titular (`holder`) de tipo `domicilio` | El id externo se guarda en `domicilios.titular_id`. |
| Tarjeta (`tarjetas_acceso`) | Tarjeta (`card`) | `numero` es el `card_code`; no se edita: para cambiarlo se borra y se crea otra. |
| Control RF | Control | Se crea con `outputs` tomadas de `fraccionamiento_botones` (salida por botón). |
| Tipo de cuota | Dos perfiles (al corriente y moroso) | `perfil_deseado` decide cuál corresponde a cada domicilio: primero `domicilios.acceso_forzado` (`activo` = al corriente, `inactivo` = moroso) y, si no hay ajuste, si el domicilio es moroso según `cuotas_para_moroso` del fraccionamiento (cuotas vencidas >= umbral). La tarea `asignar` lo agrega y quita los demás. El proceso diario llama a `limpiar_accesos_forzados`, que borra el ajuste manual cuando ya coincide con el estado real. |
| PIN | PIN del titular | Síncrono: la acción llama a la API y, si responde bien, guarda en `pines_acceso`. No pasa por la cola. |

## Cola de sincronización

- Cada mutación local encola una tarea en `sincronizaciones_acceso` (entidad, operación, carga) solo si el fraccionamiento tiene instalación.
- Un trabajador procesa la cola por fraccionamiento tomando un lease (`adquirir_sincronizacion`); si otro lo tiene, el fraccionamiento se omite.
- Una tarjeta espera a que su domicilio tenga `titular_id`; un error en una tarea no bloquea las demás.
- Reintentos con escalera de espera; a los 20 intentos o ante 400/409 la tarea pasa a `error` y se puede reintentar a mano. Con 429 se detiene respetando `Retry-After`.
- Disparo: tras cada cambio se intenta procesar de inmediato; además, el cron del hosting llama cada 5 minutos a `POST /api/sincronizacion/procesar` con `Authorization: Bearer <CRON_SECRET>`.
- Pantalla: `/accesos` (administrador y tesorero) y pestaña Accesos de la consola.

## Lotes

El worker procesa cada fraccionamiento en vueltas y, dentro de cada vuelta, por etapas: **titulares** (`domicilio` crear/actualizar/borrar → `holders/batch`), **permisos** (`domicilio:asignar` agrupado: un `listarPerfiles` y un `PUT …/profiles/{id}/holders` por perfil que cambia), **tarjetas** (`cards/batch`), **controles** (`controls/batch`), **teléfonos** (`phones/batch`) e **individual** (`reconciliar`, `pin:*`).
- Hasta 200 elementos por lote; un grupo de 1 tarea usa el endpoint individual. `ref` = id de la tarea.
- Cada elemento usa la misma llave de idempotencia que la llamada individual (comparten espacio de llaves); el PUT agrupado usa `asignar:{perfilId}:{sha256 de holder_ids ordenados}`.
- Una tarea no se adelanta a otra pendiente anterior de su domicilio que vaya en una etapa posterior.
- `limite` cuenta llamadas a access-core (un lote = 1). Un 429 de la llamada completa detiene la corrida; un 429 de un solo elemento reprograma solo esa tarea.

## Teléfonos (abrir llamando)

- **Origen:** `telefonos_acceso` refleja el teléfono de cada residente, con o sin app.
  - Solo entran números de 10 dígitos de domicilios cuyo tipo de cuota incluya el medio `telefono`.
  - Se respeta el tope de residentes del domicilio.
  - No hay alta manual. Las filas manuales anteriores (`residente_id` null) se conservan y solo se pueden borrar.
- **Mapeo a access-core:**
  - `telefono` → `number`.
  - El titular del domicilio → `holder_id`.
  - El nombre del residente → `description`.
  - El id externo se guarda en `telefonos_acceso.telefono_id`.
- **Cuándo se encolan tareas:**
  - Al crear, editar o borrar un residente.
  - Al cambiar el tipo de cuota de un domicilio, o los medios del tipo de cuota.
  - Al borrar un domicilio, que también encola `telefono:borrar` de sus números antes de `domicilio:borrar`.
- **Errores:**
  - 409 `conflict` (número ya registrado en la instalación) queda en error sin reintento y no bloquea las demás tareas.
  - Un 404 en `telefono:borrar` se da por hecho.

## Seguridad

`ACCESS_CORE_API_KEY` actúa como admin de todas las instalaciones de su tenant: solo se usa en el servidor y nunca lleva prefijo `NEXT_PUBLIC_`. La consola no muestra el estado de pago: la asignación de perfil se presenta como "Actualizar acceso".

## Códigos QR de visitas

- **Sin copia local:** WEADMI no guarda los QR. La app llama a `/api/app/domicilios/{id}/qr` y el servidor consulta access-core al momento.
- **Quién y para qué:** cualquier residente con app del domicilio puede listar, crear y revocar pases. Los pases quedan a nombre del titular del domicilio (`holder_id` = `domicilios.titular_id`).
- **Crear:** se permite solo si se cumplen las tres condiciones:
  - el tipo de cuota incluye el medio `qr`;
  - el domicilio no está inactivo (`moroso_efectivo` falso);
  - hay instalación y titular.
- **Revocar:** siempre se permite. Antes se confirma con `GET /qr-codes/{id}` que el pase sea del titular del domicilio.
- **Idempotencia:**
  - al crear, la llave es `qr:{domicilioId}:{X-Idempotency-Key}`, que la app genera una vez por formulario;
  - al revocar, es `qr-revocar:{domicilioId}:{qrId}`.
- **Imagen:** el QR lleva `String(code)` en texto plano y la imagen la genera la app.
