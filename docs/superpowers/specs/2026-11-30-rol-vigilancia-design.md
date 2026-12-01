# Rol vigilancia (guardia en caseta) — Diseño

## 1. Intención
El rol `vigilancia` es para el guardia de la caseta. Hoy ve casi lo mismo que el tesorero, incluida toda la información financiera (cuotas, pagos, movimientos y reportes), que no necesita. Hay que dejarle solo lo que su trabajo requiere: ubicar a qué domicilio va una visita, contactar al residente principal cuando haga falta y abrir los accesos desde la caseta, dejando registro de quién abrió y por qué.

## 2. Metas, no metas y anti-metas
- **Metas:**
  - El menú de vigilancia muestra solo: **Inicio**, **Domicilios** (vista restringida) y **Aperturas**.
  - **Domicilios:** búsqueda por dirección. Por cada domicilio, solo la dirección y el **residente principal**. Su teléfono sale enmascarado (`614 *** **67`) y se ve completo con el botón **"Ver teléfono"**. Cada vez que se revela queda registrado.
  - **Aperturas:** una pantalla para abrir los accesos del fraccionamiento desde la caseta. Pide un **motivo** de una lista desplegable y, opcionalmente, el domicilio al que va la visita. Cada apertura queda registrada con el guardia, el motivo y el resultado.
  - **Inicio** solo con información que vigilancia sí puede ver.
  - Las aperturas de vigilancia usan un **titular de WEADMI** propio del fraccionamiento en access-core, no el de un domicilio. El panel registra la apertura como "Vigilancia · {nombre del guardia}".
- **No metas:**
  - Crear o revocar pases QR.
  - Ver tarjetas, controles, PIN o teléfonos de acceso.
  - Ver otros residentes del domicilio.
  - Llamar desde la plataforma. El guardia marca desde su teléfono.
- **Anti-metas:**
  - Que vigilancia vea montos, adeudos o el motivo financiero de una restricción.
  - Que pueda obtener una lista completa de teléfonos o exportarla.
  - Aperturas sin registro.
  - Que el rol pueda leer por API o RLS lo que la interfaz le oculta.

## 3. Enfoques
- **A, elegido por el usuario:** un titular de WEADMI por fraccionamiento para las aperturas de vigilancia, más la bitácora con motivo.
- **Descartado:** abrir con el titular del domicilio visitado. Haría falta elegir siempre un domicilio, la apertura quedaría a nombre de ese residente y no funcionaría para proveedores ni emergencias.

## 4. Diseño

### 4.1 Permisos (servidor y RLS, no solo menú)
- **Rutas:** las de Cuotas, Pagos, Movimientos, Reportes, Accesos, Residentes, Usuarios y Configuración rechazan a vigilancia, tanto en el menú como en la página y en las acciones de servidor.
- **RLS:** se revisan las políticas de las tablas financieras y de medios de acceso (cuotas, pagos, movimientos, tarjetas, controles, pines, teléfonos) para que `vigilancia` no lea filas.
  - Hoy varias usan "miembro del fraccionamiento" en general, y eso hay que cerrarlo.
  - `residentes` y `domicilios` siguen legibles solo para lo que necesita la vista restringida. Si la RLS no puede limitar columnas, se usa una vista o un RPC `security definer` que devuelva únicamente dirección, nombre del residente principal y teléfono enmascarado.

### 4.2 Domicilios (vista de vigilancia)
- **Lista:** dirección y nombre del residente principal, con búsqueda por dirección o por nombre. No hay detalle de domicilio para vigilancia.
- **Teléfono:**
  - Se muestra enmascarado: los primeros 3 dígitos y los últimos 2.
  - **"Ver teléfono"** llama a una acción de servidor que devuelve el número completo y registra la consulta en `consultas_telefono_vigilancia` (fecha, usuario, domicilio y residente).
  - Límite: 30 consultas por hora por guardia. Al pasarlo, muestra "Has consultado demasiados teléfonos, espera un momento".
  - Si el domicilio no tiene residente principal o no tiene teléfono: "Sin teléfono registrado".
- **Estado de acceso:** se muestra "Acceso activo" o "Acceso restringido", sin decir el motivo.

### 4.3 Titular de WEADMI para aperturas
- **Datos:** `fraccionamientos.titular_vigilancia_id uuid null`, el id en access-core.
- **Configuración en la consola** (pestaña Accesos del fraccionamiento), con la sección "Aperturas de vigilancia":
  - **"Crear titular de vigilancia"** crea en access-core un titular de tipo persona llamado "Vigilancia WEADMI" y guarda su id. Es idempotente: si ya existe, no crea otro.
  - **Selector "Permiso de vigilancia":** el perfil de access-core que tendrá ese titular. Al guardarlo, se agrega el titular a ese perfil, igual que las asignaciones de permisos de los domicilios.
  - **Estado:** "Sin configurar", "Listo" o "Error de sincronización".
- **Mientras no esté listo,** la pantalla Aperturas de vigilancia dice "Las aperturas desde caseta aún no están configuradas. Pide al administrador de la plataforma que las active".

### 4.4 Pantalla Aperturas (vigilancia)
- **Botones:** muestra los botones configurados para la app del fraccionamiento (`app_botones` y sus salidas), con el mismo nombre e ícono.
- **Al tocar un botón** se abre un diálogo con:
  - **Motivo**, obligatorio, de una lista: Visita, Proveedor o servicio, Paquetería, Emergencia, Residente sin tarjeta o control, Otro;
  - **Domicilio**, opcional, con búsqueda; si el motivo es "Visita", es obligatorio;
  - **Nota**, opcional, de hasta 120 caracteres, obligatoria si el motivo es "Otro";
  - el botón **"Abrir"**.
- **Servidor:** la acción `abrirDesdeCaseta(botonId, motivo, domicilioId?, nota?)`:
  - valida el rol, el botón y el titular de vigilancia;
  - llama a `abrirSalida(instalacion, salida, { holderId: titular_vigilancia_id, requestedBy: 'Vigilancia · {nombre}' })`;
  - registra la apertura en la bitácora;
  - aplica el mismo límite de intentos que la app.
- **Bitácora:** se extiende `aperturas_remotas`:
  - `domicilio_id` pasa a ser nullable;
  - se agregan `origen` ('app' | 'vigilancia', por omisión 'app'), `motivo` y `nota`.
- **Resultado en la pantalla:** "Abierto ✓" en verde, o el mensaje de error, con los mismos colores que la app.

### 4.5 Inicio de vigilancia
Sin datos financieros. Muestra:
- **Mis aperturas de hoy:** cuántas, con las últimas 5 (hora, acceso, motivo y domicilio).
- **Pases QR vigentes hoy** del fraccionamiento: cuántos y la lista breve (domicilio, nombre del pase, hasta qué hora). Solo lectura, desde access-core.
- **Accesos rápidos** a Aperturas y Domicilios.

### 4.6 Para el administrador
En **Accesos**, el administrador ve la bitácora de aperturas de vigilancia (fecha, guardia, acceso, motivo, domicilio y resultado) y la de consultas de teléfono, con filtro de fechas.

## 5. Decisiones mías (corregibles)
- La lista de motivos y que "Visita" exija domicilio.
- Límite de 30 consultas de teléfono por hora.
- El titular "Vigilancia WEADMI" es uno por fraccionamiento, y su permiso se elige en la consola.
- El Inicio de vigilancia muestra sus aperturas del día y los pases QR vigentes.
- El administrador ve las dos bitácoras en Accesos.

## 6. Pruebas
- **Permisos:**
  - vigilancia no entra a las páginas ni a las acciones restringidas;
  - las pruebas pgTAP confirman que con su sesión no lee cuotas, pagos, movimientos, tarjetas, controles, pines ni teléfonos;
  - solo obtiene el teléfono completo por la acción, que deja registro.
- **Aperturas:** validación del motivo, del domicilio y de la nota; sin titular configurado; resultado registrado con origen y motivo; límite de intentos.
- **Consola:** crear el titular de forma idempotente y asignarle el permiso.
- **Interfaz:** el menú de vigilancia, la vista de domicilios, el diálogo de apertura y el Inicio.
- **Verificación manual** contra la instalación local de access-core, con autorización: crear el titular, asignarle el permiso, abrir un acceso y ver el registro en el panel.
