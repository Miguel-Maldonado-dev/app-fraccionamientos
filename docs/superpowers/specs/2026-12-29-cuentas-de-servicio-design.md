# Cuentas de servicio — diseño

Fecha: 2026-12-29 · Estado: borrador para aprobación

## Intención

Los fraccionamientos necesitan dar acceso a quien no es residente ni paga cuota:
recolección de basura, gas, mantenimiento, y el personal de WEADMI que entra a
probar el panel y la app. Hoy la única forma es crear un domicilio ficticio con
un tipo de cuota, lo que genera cargos, puede volverlo moroso y altera la
morosidad e indicadores que ve la administración.

Una **cuenta de servicio** es un domicilio más, marcado como de servicio: tiene
medios de acceso (tarjetas, teléfonos, PIN) y residentes que usan la app tal cual
hoy, pero queda fuera de toda la cobranza.

## Metas

- Botón **"Crear cuenta de servicio"** en Domicilios, para administrador y super
  administrador (también desde la consola del super admin por fraccionamiento).
- Al crearla se captura un nombre (p. ej. "Servicio de basura") y se elige un
  **perfil de acceso del panel**, propio de cada cuenta; editable después desde
  su ficha.
- La cuenta nunca es morosa: siempre usa su perfil. "Forzar acceso
  activo/inactivo" sigue funcionando igual que en un domicilio.
- No se le pueden asignar tipos de cuota, cuotas ni pagos (bloqueado en la base
  de datos, no solo en la interfaz).
- No mueve ningún indicador: morosidad, resumen financiero, cuotas, reportes de
  pagos, conteos de domicilios, cobranza.
- Visible para admin y super admin en la lista de Domicilios con una etiqueta
  "Servicio" y un filtro para verlas solas.
- Residentes, medios de acceso, sincronización con access-core y app móvil
  funcionan exactamente igual que en un domicilio normal.

## No-metas

- **Ningún cambio en la app móvil** (ya publicada). La app ve una cuenta de
  servicio como un domicilio al corriente, sin adeudo y sin botón de pagar; todo
  lo decide el servidor.
- No se oculta a la administración.
- No se convierte un domicilio normal en cuenta de servicio ni al revés
  (decisión mía: evita migrar cuotas/pagos históricos; si se necesita, se borra y
  se crea de nuevo).

## Anti-metas (sería un fracaso aunque funcione)

- Que una cuenta de servicio aparezca en porcentajes de morosidad, totales por
  cobrar, conteos de domicilios o reportes financieros.
- Que el cron o "Generar cuotas" le genere cargos.
- Que sus medios queden sin perfil y no se sincronicen con el panel.
- Requerir una nueva versión de la app.

## Enfoques considerados

- **A. Marca en `domicilios`** (elegido). Reutiliza todo el control de accesos,
  residentes y app; el trabajo es excluirla de lo financiero y bloquear cuotas.
- **B. Tabla aparte de cuentas de servicio.** Separación total, pero duplica
  medios, sincronización y residentes, y la app solo entiende domicilios: obliga
  a cambiarla. Descartado.
- **C. Tipo de cuota exento de $0.** Casi sin código, pero el domicilio sigue
  contando en conteos y porcentajes. Descartado.

## Diseño

### Datos

- `domicilios.es_servicio boolean not null default false`.
- `domicilios.perfil_servicio_id uuid null` — perfil de acceso del panel para la
  cuenta. Restricción: `es_servicio` ⇒ `perfil_servicio_id is not null`;
  `not es_servicio` ⇒ `perfil_servicio_id is null`.
- `es_servicio` no se puede cambiar después de insertar (trigger).
- Trigger/restricción que rechaza insertar en `domicilio_concepto`, `cuotas` y
  pagos ligados a un domicilio con `es_servicio = true`.

### Acceso

- `private.es_moroso` y `private.moroso_efectivo` devuelven `false` para cuentas
  de servicio.
- `public.perfil_deseado`: para cuentas de servicio devuelve
  `perfil_servicio_id` (respetando `acceso_forzado` igual que hoy); para el resto,
  sin cambio. Así la sincronización con access-core y el estado de la app
  funcionan sin tocarlos.
- Cualquier otra regla que hoy exija un tipo de cuota para permitir teléfono o
  tarjeta (p. ej. `acceso_telefono` / `acceso_tarjeta` de
  `concepto_pago_acceso`) se considera permitida para cuentas de servicio.

### Exclusión de lo financiero

Filtrar `es_servicio = false` en todo lo que cuenta, cobra o reporta dinero:
generación de cuotas (cron, `generar_cuotas*`, `cobranza_generar_cuotas`),
`resumen_domicilios`, `resumen_financiero_completo`, `resumen_cuotas_periodo`,
`resumen_pagos`, `cobranza_resumen`, `reporte_pagos_*`, tablero y consola de
cobranza del super admin. El constructor audita todas las funciones y vistas que
leen `domicilios`; cada exclusión lleva su prueba pgTAP.

Lo operativo **sí** las incluye: lista de Domicilios (con etiqueta), residentes,
medios, aperturas y reporte de accesos (son aperturas reales).

### Vigilancia

No aparecen en listas de cobranza de vigilancia; sí al buscar un acceso, con la
etiqueta "Servicio" (propuesta aceptada sin objeción).

### Interfaz (admin y consola)

- Botón "Crear cuenta de servicio" junto a "Agregar domicilio": nombre + selector
  de perfil de acceso (los mismos perfiles que ya se ofrecen al configurar tipos
  de cuota).
- Ficha de la cuenta: sin secciones de cuotas, pagos ni tipo de cuota; muestra y
  permite cambiar el perfil; conserva residentes, medios, acceso forzado y
  eliminar.
- Lista de Domicilios: etiqueta "Servicio" y filtro "Cuentas de servicio".

## Restricciones

- Migraciones nuevas, nunca editar las aplicadas; probar con
  `migration up --local`. RLS por `fraccionamiento_id` como el resto.
- TDD: pgTAP para base de datos, Vitest para el admin.
- Next 16: leer la guía en `node_modules/next/dist/docs/` antes de tocar código.
- La API `/api/app/*` y la app no cambian de contrato.

## Decisiones mías (revisar)

- El nombre de la cuenta se guarda en `direccion` (único por fraccionamiento,
  igual que hoy); `fecha_alta` = fecha de creación.
- No se convierte domicilio ↔ cuenta de servicio.
- Si el fraccionamiento no tiene perfiles de acceso disponibles (sin panel
  configurado), el botón se muestra deshabilitado con el motivo.
- Aperturas y reporte de accesos sí incluyen las cuentas de servicio.

## Queda al constructor

- Lista exacta de funciones/vistas a filtrar (auditoría completa).
- Nombre de la etiqueta del filtro y textos menores de la interfaz.
- Cómo se muestra el perfil en la ficha.
