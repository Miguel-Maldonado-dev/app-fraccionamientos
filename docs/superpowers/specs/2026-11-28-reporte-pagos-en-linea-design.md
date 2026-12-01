# Reporte "Pagos en línea" — Diseño (cambio pequeño)

## Intención
El reporte "Pagos por usuario" solo muestra los pagos que registra el personal de administración. Los pagos en línea quedan a nombre del residente que pagó, así que ahí no aparecen. La administración necesita ver qué se cobró en línea, quién pagó, cuánto se fue en comisiones y la referencia de Stripe para conciliar con el depósito.

## Enfoques
- **A, elegido por el usuario:** una pestaña nueva "Pagos en línea" en Reportes, con filtro de fechas y exportación.
- **B, descartado:** una opción "Pagos en línea" en el selector de usuario del reporte actual. Mezcla personas con un canal de pago y no tiene dónde mostrar la comisión ni la referencia.

## Diseño
- **Pestaña** `?tab=en-linea` en `/reportes`, con ícono de tarjeta. La ven los mismos roles que ven Reportes hoy.
- **Filtros:** fecha inicio y fecha fin, por fecha de pago, con la misma validación del reporte actual. No hay más filtros.
- **Fuente de datos:** `pagos_en_linea` en estado `pagado` o `revisar`, con sus pagos (`pagos.pago_en_linea_id`), el domicilio y el nombre del residente que pagó. Se lee con el cliente del usuario, así que aplica la RLS de gestión del fraccionamiento.
  - Si hace falta, se crea una vista `reporte_pagos_en_linea` con `security_invoker` que junte todo.
  - El residente se busca por `residentes.user_id = pagos_en_linea.user_id` en el domicilio. Si no está, se muestra "Residente eliminado".
- **Una fila por cuota pagada**, con estas columnas:
  - fecha de pago;
  - domicilio;
  - residente que pagó;
  - concepto y periodo;
  - importe;
  - comisión;
  - referencia de Stripe (`payment_intent`);
  - estado: "Registrado" o "Por revisar".
- **Comisión:**
  - **Absorbida por el fraccionamiento:** la comisión estimada del intento (la misma del egreso), en la primera fila de ese intento.
  - **Pagada por el residente:** la comisión que se cobró de más, con la marca "a cargo del residente".
- **Intentos en `revisar`:** no tienen pagos, así que son una sola fila con el importe del intento y el detalle. Se marcan "Por revisar".
- **Totales:** cobrado (suma de lo registrado), comisiones absorbidas y neto. Los "Por revisar" van aparte.
- **Exportación:** la misma que el reporte actual (`src/features/reportes/export/generar.ts`), con las columnas de arriba.
- **Vacío:** "No hay pagos en línea en este periodo".

## Decisiones mías (corregibles)
- Mismos roles que Reportes; solo filtro de fechas.
- La comisión se muestra una vez por intento, no se reparte entre cuotas.

## Pruebas
- La consulta o la vista: aislamiento por fraccionamiento con la RLS, pagos de varias cuotas, intento en `revisar` y residente eliminado.
- La pestaña: filtros, tabla, totales, vacío y exportación.
