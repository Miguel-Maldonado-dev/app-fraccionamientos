# Consultas de más de 1,000 registros — Diseño

## 1. Intención
PostgREST de Supabase corta las respuestas en `max_rows = 1000` sin avisar. La app base mostraba movimientos y pagos incompletos por eso, y esta app lo heredó. La auditoría encontró listas, totales, el dashboard, exportaciones y procesos del servidor que se cortarían en un fraccionamiento grande. Objetivo: ninguna consulta que pueda crecer depende de traer todo en una sola petición.

## 2. Metas, no metas y anti-metas
- **Metas:**
  - Las listas grandes se paginan en el servidor.
  - Los totales y conteos se calculan en SQL.
  - Las exportaciones y los procesos del servidor leen todo por páginas.
  - Mismo comportamiento para todos los roles; RLS sin cambios.
- **No metas:**
  - Cambiar `max_rows`.
  - Paginar consultas acotadas por domicilio o los catálogos.
  - Scroll infinito.
- **Anti-metas:**
  - Totales o exportaciones que no coincidan con el filtro aplicado.
  - Romper la búsqueda o los filtros actuales.
  - Pedir más de 1,000 filas en una sola petición.

## 3. Enfoques
- **A, elegido:** paginación del servidor por URL (`?pagina=N`), 50 filas por página, filtros y búsqueda en el servidor, totales en SQL. Para exportaciones y procesos, un `leerTodo` común.
- **Descartado:** subir `max_rows` o traer todo con `leerTodo` en las pantallas. Funciona, pero es lento y pesado con miles de filas, y vuelve a romperse al crecer.

## 4. Diseño

### 4.1 Utilidades comunes (`src/lib/supabase/`)
- **`leer-todo.ts`:** `leerTodo(consulta)`, movido desde `src/features/carga-masiva/snapshot.ts`, que lo importa de aquí. Usa páginas de 1,000 con `.range()` y exige un `.order()` estable (por `id`).
- **`paginar.ts`:** `paginar(query, pagina, tamano = 50) → { filas, total, pagina, paginas }`, con `.range()` y `count: 'exact'`. Una página fuera de rango se ajusta a la última.
- **Componente `Paginador`** (`src/components/paginador.tsx`): muestra "Mostrando 51–100 de 1,234" y los botones Anterior y Siguiente. Cambia `?pagina=` conservando los demás parámetros de la URL. Si hay una sola página, no se muestra.
- **Filtros y búsqueda:** van en la URL (`?q=`, `?anio=`, etc.). La búsqueda escribe en la URL con un retraso de 300 ms y regresa a la página 1. Las tablas dejan de filtrar en el navegador cuando la lista está paginada.

### 4.2 Pantallas paginadas
Las primeras dos llevan además totales en SQL y exportación completa:

| Pantalla | Filtros en el servidor | Totales en SQL | Exportación |
|---|---|---|---|
| Movimientos | los que ya tenga la pantalla (tipo, método, fechas) y búsqueda | RPC `resumen_movimientos(filtros)` (security invoker), con ingresos, egresos y saldo | `leerTodo` con los mismos filtros, desde una acción de servidor |
| Pagos | los existentes y búsqueda | si la pantalla muestra totales, RPC equivalente | si existe, `leerTodo` |

Estas otras solo se paginan:

| Pantalla | Filtros en el servidor |
|---|---|
| Cuotas del periodo | año, mes, estatus y búsqueda |
| Domicilios | búsqueda y estatus (para vigilancia, ver §4.5) |
| Residentes | búsqueda y domicilio |
| Usuarios | estado y búsqueda |
| Tareas abiertas de sincronización (Accesos y consola) | estado; sin el `.in()` gigante: el domicilio viene en una vista o JOIN |

### 4.3 Dashboard (Inicio)
- **Últimos movimientos:** se pide `.limit(5)`.
- **Unidades y estados de cuotas:** conteos en SQL (RPC o `count` con `head: true`), sin descargar los domicilios.

### 4.4 Lecturas completas en el servidor con `leerTodo`
- `listDomiciliosConsola`: domicilios, residentes principales y `domicilio_concepto`.
- `botones-actions` (controles), `catalogos/actions` (`domicilio_concepto`) y `fraccionamientos/actions` (domicilios sin titular y tareas).
- `registros-acceso/actions` (`domiciliosConTitular`): leer solo el domicilio filtrado cuando hay filtro, y `leerTodo` cuando no.
- `listDomiciliosOptions` (selectores): `leerTodo`.
- Exportaciones de reportes (pagos por usuario y pagos en línea): `leerTodo`.
- `filasDeEstado`: devolver la última tarea por entidad (`distinct on`) en una vista o RPC.

### 4.5 Vigilancia
`domicilios_vigilancia`: agregar `p_limite` (50) y `p_desde`, o paginar con `.range()`. La pantalla del guardia pagina igual que las demás, y la búsqueda para el diálogo de apertura pide como máximo 50.

## 5. Decisiones mías (corregibles)
- 50 filas por página, con Anterior/Siguiente y conteo total.
- Filtros en la URL, así que se pueden compartir y recargar.
- Las listas de un domicilio en web y app no se paginan (crecen unas 12 al año).

## 6. Pruebas
- **Vitest:**
  - `paginar` (rangos, total y página fuera de rango);
  - `leerTodo` (varias páginas);
  - en cada pantalla, que la consulta usa `.range()` y los filtros llegan al servidor;
  - que los totales vienen de la RPC;
  - que la exportación usa `leerTodo`.
- **pgTAP:** las RPC de totales y de conteos respetan la RLS por fraccionamiento y coinciden con la suma de las filas.
- **Prueba de volumen en local:** insertar más de 1,000 movimientos y pagos en un fraccionamiento de prueba y comprobar el conteo, la última página, los totales y la exportación. Después borrar esos datos.
