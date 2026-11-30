# Seguimiento — mejoras (1.7.0) · contrato entre backend y interfaz

Origen: petición del usuario (alertas, objetivos, vista de clase ordenable, PDF más completo, comparar con la media/otro alumno).
**Sin cambio de formato incompatible:** `seguimiento.json` sigue en `version: 1`; el campo nuevo `goals` es opcional (archivo viejo → `{}`).
**Seguimiento sigue independiente**: no importar código del CRM ni de otras herramientas (solo `src/shared/*` como ya hace).
Todo texto de usuario: `esc()` en HTML del PDF y `text:` / `h()` en la interfaz (nunca innerHTML con datos de usuario).

## Agente A — backend (archivos: `lichess.js`, `store.js`, `index.js`, `preload.js`, `documents.js`, `renderer/chart.js`, `test/seguimiento.test.js`)

### lichess.js (puras; exportar en `api` y, por el UMD, también en `window.SeguimientoLogic`)
- `INACTIVE_DAYS = 21`, `DROP_POINTS = 40`.
- `lastActivity(history)` → `'YYYY-MM-DD'|null`: la fecha más reciente del último punto de cualquier modalidad de `cache.history` (objeto `{perf:[{date,rating}]}`).
- `alerts(cache, today)` → array (vacío si `!cache` o sin historial). Elementos:
  - `{ kind:'inactive', days }` si `daysBetween(lastActivity, today) >= INACTIVE_DAYS`.
  - `{ kind:'drop', perf, change }` si alguna modalidad tiene `variation(h,30,today) <= -DROP_POINTS`; solo la peor (la de menor `change`).
  - Orden: `drop` primero, luego `inactive`.
- `average(histories, perf, today, days)` → `[{date, rating}]` media de clase: `histories` = array de `cache.history`; usa solo los que tienen `perf`; fechas = unión de fechas en `inRange(..., days, today)`; para cada fecha, media (redondeada) del ELO de cada alumno en esa fecha o antes (los que aún no tienen punto se excluyen). `[]` si ninguno.
- `goalProgress(goal, current)` → `{ pct, reached, left }`; `pct` entero 0–100 = `(current-start)/max(1,target-start)` acotado (si `start` es null, `start = current` → 0 %); `reached = current >= target`; `left = max(0, target-current)`. `current` null → `{pct:0,reached:false,left:goal.target}`.
- `goalStatus(goal, current, today)` → `'reached' | 'overdue' | 'open'` (overdue: `by < today` y no alcanzado).

### store.js
- `goals: { [personId]: { perf, target, by, start, setAt } }`; `perf` ∈ `PERFS`, `target` entero 100–3500, `by` `YYYY-MM-DD` válido, `start` entero|null, `setAt` `YYYY-MM-DD`. `empty()` incluye `goals:{}`; `sanitize` descarta los inválidos (y acepta ausencia).
- `setGoal(id, { perf, target, by, start })`: valida (mensajes en español como el resto; persona debe ser `crm:*` o manual existente; `by` no puede ser anterior a hoy), sustituye el objetivo anterior, `setAt` = hoy (`now()`). `clearGoal(id)`. `remove(id)` borra también su objetivo.
- `listPeople(crm, data)`: cada persona incluye `goal` (objeto|null).

### index.js / preload.js (todo con `handle` ya existente, devuelve `state()`)
- `seguimiento:setGoal` `{ id, perf, target, by }` → el proceso principal calcula `start` = rating actual de esa modalidad en la caché de la persona (o null). Devuelve `state()`.
- `seguimiento:clearGoal` `id` → `state()`.
- `seguimiento:pdfClass` `{ perf, range, note }` → diálogo de guardar y `{ ok, file }|{ ok:false, canceled }`; error si nadie tiene datos.
- preload: `setGoal`, `clearGoal`, `pdfClass` (actualizar el comentario de cabecera).
- `seguimiento:pdf` sin cambio de firma; la persona ya trae `goal`.

### documents.js
- Informe individual añade: (1) bloque **Objetivo** si `person.goal` (texto «Objetivo: llegar a X en <modalidad> antes del dd/mm/aaaa», ELO actual, barra de progreso en HTML/CSS inline, estado alcanzado/vencido/en curso); (2) línea **Mejor modalidad del periodo** (mayor `variation` positiva en `range`; se omite si ninguna sube); (3) columna **Días con partidas** en la tabla = nº de puntos del historial dentro del periodo (aclarar en el pie que Lichess no da el nº exacto de partidas por periodo; «Partidas» sigue siendo el total).
- `classReportHtml(people, o)` y `buildClass(people, o)` (misma forma que `build`): informe de **clase** para el profesor (`o = { perf, range, note, today }`): cabecera «Informe de clase», línea resumen (alumnos con datos, ELO medio), gráfica de la media (`average` + `chartSvg` tema claro), tabla por alumno ordenada por nombre: ELO, 30 d, 90 d, última partida (dd/mm/aaaa), objetivo (progreso %), alertas en texto; alumnos sin datos al final en una línea. Pie: «Uso del profesor: contiene datos de todos los alumnos; para las familias usa el informe individual.» Error en español si nadie tiene datos. Archivo `chedex-informe-clase-<fecha>.pdf`.

### renderer/chart.js
- `chartSvg(points, { …, compare: [{ points, color }] })`: líneas adicionales discontinuas con la misma escala (el eje Y y el rango X se calculan sobre todas las series). Sin `compare` la salida debe ser idéntica a la actual. Color por defecto de comparación: `#7aa2f7` (oscuro) / `#3b6fd4` (claro).

### Pruebas (`test/seguimiento.test.js`, sin Electron)
Funciones puras anteriores (casos límite: sin datos, 20/21 días, −39/−40, media con alumnos que empiezan tarde), store (objetivo ida y vuelta, archivo viejo sin `goals`, `goals` corrupto se descarta, `remove` lo borra, validaciones), informes (contenido, `esc` ante `<script>` en nombre/nota, clase sin datos lanza), chart (`compare` no cambia la salida sin él, aparece el trazo extra con él).

## Agente B — interfaz (archivos: `renderer/app.js`, `renderer/style.css`, `renderer/index.html` solo si hace falta, nuevo `test/ui/seguimiento.ui.js`)

Usa solo el contrato de arriba (puedes ir sabiendo que A lo implementa en paralelo; no toques los archivos de A). Estado nuevo en `st`: `sort` (`'name'|'elo'|'up'|'down'|'idle'`, por defecto `'name'`), `onlyAlerts`, `compare` (`'none'|'avg'|<personId>`).

**Lista**
- Selector de orden: Nombre · ELO (mayor primero) · Sube más (variación 30 d mayor primero) · Baja más (menor primero) · Más tiempo sin jugar (días desde `lastActivity`, mayor primero). Los sin datos siempre al final.
- Columna **Última partida** («hace N días» / «hoy», con `lastActivity`) y columna **Objetivo** (mini barra con % y modalidad; vacío si no hay).
- Alertas (`S.alerts(p.cache, st.today)`): píldoras en la celda Estado («Sin jugar 34 días», «−55 en 30 días · Blitz»). Resumen sobre la tabla «N alumnos con alertas» que filtra con un botón (`onlyAlerts`); si hay 0, texto neutro.
- Botón **Informe de clase** (deshabilitado sin alumnos con datos) → formulario modalidad / periodo / comentario → `api.pdfClass`.

**Detalle**
- Panel **Objetivo**: muestra modalidad, ELO objetivo, fecha límite, barra de progreso (`S.goalProgress`) y estado (`S.goalStatus`: alcanzado ✓ / vencido / días que quedan). Botones Poner/Cambiar objetivo (formulario: modalidad, ELO objetivo, fecha límite — comprueba qué tipos de campo admite `shared/ui.js`; si no hay `date`, usa texto `AAAA-MM-DD` con validación) y Quitar (con `ask`). Llama a `api.setGoal` / `api.clearGoal`.
- Control **Comparar con**: Nadie · Media de la clase · cada otro alumno con datos en esa modalidad. Dibuja con `chartSvg(..., { compare })` sobre el mismo periodo (`S.average` para la media; si hay <2 alumnos con datos para la media, desactiva esa opción con aviso). Leyenda HTML bajo el gráfico (color y nombre). Se restablece a «Nadie» al cambiar de alumno.

**Compatibilidad**: respetar los `data-k` existentes (los arneses los usan); añadir `data-k` a todo control nuevo (`sort`, `only-alerts`, `class-pdf`, `goal-set`, `goal-clear`, `compare`). CSP: sin scripts inline. Mantener el estilo y las clases de `shared/tool.css`.

**Arnés** `test/ui/seguimiento.ui.js` (se ejecuta a mano con `node_modules\.bin\electron test/ui/seguimiento.ui.js`, como `test/ui/torneos.ui.js`, que debes leer como modelo): userData temporal con `crm/crm.json` (4–5 alumnos, 3 con Lichess) y `seguimiento/seguimiento.json` con cachés (fechas relativas a hoy: uno activo y subiendo, uno inactivo 30 días, uno que cae −60, uno sin caché) y un objetivo. Comprueba: orden por cada criterio, filtro de alertas, columnas, panel de objetivo (poner/quitar), comparar con media y con otro alumno (hay trazo extra), sin errores de consola. No pidas red: no se debe llamar a Lichess.

## Reglas comunes
- No tocar CRM, Torneos, `shared/*` (salvo lo estrictamente necesario; avisar).
- `npm test` debe pasar. No hacer commit ni publicar.
- Informar al final: archivos tocados, qué se probó, qué no.
