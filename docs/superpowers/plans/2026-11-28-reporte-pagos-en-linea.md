# Reporte "Pagos en línea" — Plan de implementación

> **Para agentes:** usa superpowers:subagent-driven-development. **Modo sin commits:** nunca uses `git add`, `git rm` ni `git commit`. Supabase solo en local: `supabase migration up --local </dev/null`, nunca `db reset`. Lee `node_modules/next/dist/docs` antes de tocar páginas de Next 16.

**Objetivo:** agregar una pestaña "Pagos en línea" en `/reportes`, con filtro de fechas, tabla, totales y exportación.

**Spec:** `docs/superpowers/specs/2026-11-28-reporte-pagos-en-linea-design.md`.

## Restricciones globales
- Usa el cliente del usuario (con RLS) y una vista `security_invoker` si hace falta.
- Textos de la pantalla:
  - "Pagos en línea"
  - "Registrado"
  - "Por revisar"
  - "Residente eliminado"
  - "a cargo del residente"
  - "No hay pagos en línea en este periodo"
- La comisión aparece una sola vez por intento.
- Reutiliza los filtros, la validación de fechas y la exportación del reporte "Pagos por usuario".

## Enfoque de revisión
1. Un usuario de otro fraccionamiento no ve estos pagos.
2. Un intento con 3 cuotas genera 3 filas y una sola comisión.
3. Un intento en `revisar` aparece una vez, marcado, y no entra en el total cobrado.
4. Si el residente se borró (`user_id` nulo o sin residente), se muestra "Residente eliminado".
5. Con un rango sin pagos se muestra el estado vacío.

---

### Task 1: Pestaña "Pagos en línea"
**Archivos:**
- Migración nueva con la vista, si hace falta, y su prueba pgTAP.
- `src/features/reportes/queries.ts`, con la consulta nueva y su prueba.
- Componentes en `src/features/reportes/components/pagos-en-linea-*.tsx`, con sus pruebas.
- `src/features/reportes/components/reportes-tabs.tsx`.
- `src/app/(app)/reportes/page.tsx`, donde `TABS` incluye `'en-linea'`.
- La exportación en `src/features/reportes/export/`.

**Pasos:**
- [ ] Hacer la vista o la consulta según la spec. Calcular la comisión del intento como lo hace la RPC `registrar_pago_en_linea`:
  - si `comision = 0`: `round(total × tarifa_pct × 1.16 + tarifa_fijo × 1.16, 2)`;
  - si no, la `comision` del intento, marcada "a cargo del residente".
- [ ] Hacer la pestaña con filtros, tabla, totales y exportación, al estilo de `pagos-usuario-*`.
- [ ] Escribir pruebas para los 5 puntos del Enfoque de revisión, más las de la pestaña y la exportación.
- [ ] Correr `npx vitest run`, `npx tsc --noEmit` y `supabase test db </dev/null`.
