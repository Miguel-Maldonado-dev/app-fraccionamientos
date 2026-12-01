# Números de acceso por llamada desde los residentes — Diseño

## 1. Intención
access-core ya tiene el módulo de llamadas: `GET|POST /installations/{id}/phones`, `PATCH|DELETE /phones/{phoneId}` y `POST /phones/batch` (ver `docs/integraciones/access-core-openapi.json`). Un teléfono tiene `number` de 10 dígitos, `holder_id` y una `description` opcional. Si otro teléfono vivo de la instalación ya tiene ese número, la API responde 409 `conflict`.

Hoy en WEADMI:
- solo el teléfono de un residente **con app** se copia a `telefonos_acceso`;
- el administrador también puede agregar números a mano con "Agregar Número";
- nada se envía a access-core.

**Objetivo:** el teléfono de cada residente es su número de acceso por llamada, tenga app o no, y se sincroniza con access-core.

## 2. Metas, no metas y anti-metas
- **Meta:** todo residente con teléfono de 10 dígitos tiene su número de acceso, si el tipo de cuota del domicilio habilita el medio `telefono`. Es automático, sin casilla (lo decidió el usuario).
- **Meta:** crear, editar y borrar teléfonos en access-core con la cola `sincronizaciones_acceso`, usando lotes.
- **Meta:** quitar el botón "Agregar Número". La lista queda de solo consulta.
- **No meta:** cambiar la app móvil.
- **No meta:** registrar números que no pertenecen a un residente. Quien no vive en el domicilio se da de alta como residente sin app.
- **Anti-meta:**
  - un número de acceso que siga funcionando después de borrar o cambiar el teléfono del residente;
  - que un 409 por número repetido bloquee las demás tareas del domicilio;
  - duplicados al reintentar.

## 3. Enfoques
- **A, elegido:** `telefonos_acceso` queda como reflejo de los residentes y se sincroniza con la cola, igual que las tarjetas.
- **B, descartado:** leer los números directamente de `residentes` y sincronizar desde ahí, sin `telefonos_acceso`. Rompe las consultas, los límites y las políticas RLS actuales, que leen `telefonos_acceso`.
- **C, descartado:** conservar el alta manual junto a la automática. Da dos fuentes para el mismo número, y la regla del límite se vuelve confusa.

## 4. Diseño

### 4.1 Datos (migración)
- `telefonos_acceso.telefono_id uuid null`: el id en access-core.
- La restricción `sincronizaciones_acceso_entidad_check` acepta también `'telefono'`.
- **Backfill:**
  - inserta en `telefonos_acceso` el teléfono de cada residente si:
    - es de 10 dígitos;
    - su domicilio habilita el medio `telefono`;
    - todavía no está en la tabla;
  - encola `telefono:crear` para cada fila sin `telefono_id`, en los fraccionamientos con instalación.
- **Las filas manuales que ya existen** (`residente_id` null) se conservan y también se sincronizan. Se pueden borrar, pero no se pueden crear nuevas.

### 4.2 Reglas locales (`src/features/residentes/telefono-acceso.ts`)
`sincronizarTelefonoAcceso` se llama en todos estos casos, no solo al dar acceso a la app:
- al crear un residente;
- al editarlo;
- al borrarlo, con `telefonoNuevo: null`;
- al dar o quitar acceso a la app, como hoy.

Reglas:
- **Validez:** el número es válido solo con exactamente 10 dígitos después de `normalizarTelefono`. Si no es válido, no se crea número de acceso y no se rechaza el residente: el teléfono también sirve de contacto. El formulario avisa: "Para abrir por llamada se necesitan 10 dígitos".
- **Cambio de número:**
  - borra la fila anterior y encola `telefono:borrar` con su `telefono_id`;
  - inserta la nueva y encola `telefono:crear`.
- **Tope:** se respeta el de hoy (`TelefonoOmitido`).
- **Se quita el comentario** "access-core no tiene API de teléfonos".

### 4.3 Cola
Las operaciones `telefono:crear|actualizar|borrar` usan el patrón preparar/aplicar de las tarjetas.

**Datos que se envían:**
- `number`: el teléfono;
- `holder_id`: el titular del domicilio;
- `description`: el nombre del residente, o vacío en las filas manuales.

**Comportamiento:**
- `aplicarResultado` guarda `telefono_id`. Si la fila ya no existe, compensa con `DELETE` y la llave `…:compensar`.
- **Omitida** si el medio `telefono` no está permitido para el domicilio, igual que las tarjetas.
- **409 `conflict`** queda en `error` con el mensaje de access-core ("El número ya está registrado"), sin reintentos, y no detiene las demás tareas.
- **Etapa nueva `telefonos`**, después de controles, con `phones/batch` (máximo 200).
- **`domicilio:reconciliar`** también crea los teléfonos que no tienen `telefono_id`.
- **Al borrar un domicilio** se encolan los borrados de sus teléfonos, como se hace con las tarjetas.

### 4.4 Cliente de access-core
`src/lib/access-core/telefonos.ts`:
- `crearTelefono`, `editarTelefono` y `borrarTelefono`;
- `loteTelefonos` en `lotes.ts`;
- los tipos `TelefonoCrear` y `TelefonoEditar` en `tipos.ts`.

### 4.5 Interfaz
- **"Números de acceso":** se quitan el botón "Agregar Número" y `NumeroDialog`. Cada número muestra el nombre del residente o "Agregado manualmente" y el estado de sincronización, igual que las tarjetas. Las filas manuales conservan "Eliminar".
- **Lista vacía:** "Los teléfonos de 10 dígitos de los residentes aparecen aquí".
- **Error 409:** en el residente se ve el mismo mensaje de error que en los otros medios.

## 5. Decisiones mías (corregibles)
- Un teléfono de menos de 10 dígitos se guarda como contacto y no como acceso; no se rechaza.
- `description` lleva el nombre del residente.
- Las filas manuales que ya existían se conservan.

## 6. Pruebas
- **Vitest:**
  - las reglas de `sincronizarTelefonoAcceso` (alta, cambio, borrado, menos de 10 dígitos, medio no habilitado, tope);
  - las operaciones de teléfono, incluidos 409, compensación y lote;
  - la etapa de teléfonos;
  - la UI sin el botón.
- **pgTAP o SQL:** la migración y el backfill.
- **Verificación manual en local** contra la instalación enlazada: 3 residentes (con app, sin app y con un número repetido). Escribe en access-core, así que se hace solo con autorización.
