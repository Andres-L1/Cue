# Ejercicios y Seguimiento · plan de implementación

> **Para agentes:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Pasos con casillas `- [ ]`.

**Objetivo:** dos herramientas independientes para el profesor (Ejercicios, Seguimiento) y un repositorio que publica cada día 1 el paquete de problemas.
**Arquitectura:** cada herramienta en su carpeta de `src/tools/`, lógica pura con tests + proceso principal + interfaz + PDF; Ejercicios descarga un paquete `.ndjson.gz` desde `chedex-puzzles`; Seguimiento lee Lichess y el CRM (solo lectura). Registro tolerante a fallos.
**Tecnología:** Electron 33, Node, chess.js, `shared/pdf`, GitHub Actions. Tests: scripts `node test/<x>.test.js` con `assert`, como los existentes.
**Spec:** `docs/2026-11-29-ejercicios-seguimiento-design.md` (leer entero antes de empezar).

## Restricciones globales
- Nada de código existente cambia salvo `src/tools/index.js` (registro con `try/catch`) y la lista `test` de `package.json` (solo se **añaden** tests). Prohibido tocar `shared/crm-students.js`, CRM y Torneos.
- Ejercicios y Seguimiento no se importan entre sí. IPC `ejercicios:*` / `seguimiento:*`, datos en `userData/<id>/`, partición propia, `roles: ['profesor','admin']`, textos en español propios, diseño Chedex (`shared/theme.css`, `tool.css`, `ui.js`, `shared/pdf`).
- Red solo en el proceso principal: `fetch` con `AbortSignal.timeout`, `User-Agent: chedex.app (Launcher)`. Sesión de la ventana: cancelar todo lo que no sea `file:`/`data:`. Sin datos en logs.
- Escritura atómica (temporal + rename); archivo ausente o dañado nunca rompe nada.
- Versión del Launcher: 1.6.0 solo al publicar, tras pasar todo (Tarea 6).

## Revisión de casos límite (cada línea tiene su test en la tarea dueña)
1. Línea corrupta o campos vacíos en el CSV de Lichess → se omite sin parar el build (T1).
2. Pack descargado incompleto o con `sha256` distinto → no se instala y la base anterior queda intacta (T2).
3. Menos problemas que los pedidos, o 0 → aviso claro, no ficha vacía (T2).
4. Usuario de Lichess inexistente, 429 o sin red → error por alumno, caché anterior visible, resto sigue (T4).
5. Historial vacío o modalidad ausente (`rating-history` sin puntos) → «sin datos», sin gráfica rota (T4).

---

### Tarea 1: repositorio `chedex-puzzles` (paquete mensual)
**Archivos (repo nuevo, carpeta hermana `C:\Users\tomih\Desktop\chedex-puzzles`):** `scripts/build.js`, `test/build.test.js`, `test/fixtures/sample.csv`, `.github/workflows/monthly.yml`, `state.json`, `README.md`, `package.json`.
**Produce:** `parseRow(line) -> {id,fen,moves,rating,themes[],popularity,nbPlays,rd} | null`; `keep(p, opts) -> boolean`; `buildPack(csvStream, opts) -> { ndjsonGz: Buffer, manifest }`; release `pack-AAAA-MM` con `puzzles-v1.ndjson.gz` y `manifest-v1.json` = `{ format:1, date, count, bytes, sha256, source:{ lastModified } }`; línea del pack: `{id,fen,moves,rating,themes,popularity}`.
- [ ] Crear el repo público con `gh repo create Andres-L1/chedex-puzzles --public` y clonarlo en la carpeta hermana.
- [ ] Test `parseRow` con la cabecera real (`PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,Themes,GameUrl,OpeningTags`, **verificarla** en el CSV real) y línea corrupta → `null`; test `keep` y tope por tema/banda (ningún tema vacío).
- [ ] Implementar `build.js` en streaming (sin cargar el CSV entero), umbrales iniciales `rd ≤ 90, popularity ≥ 90, nbPlays ≥ 500`, ajustables para ≤ ~200 000 problemas y ≤ ~25 MB; medir y anotar el tamaño real en el README.
- [ ] Validación previa a publicar: recuento mínimo y muestra aleatoria de ≥200 problemas con FEN y jugadas legales (chess.js); si falla, el script sale con error.
- [ ] Workflow: `cron` día 1 a las 06:00 UTC + `workflow_dispatch`; compara `Last-Modified` con `state.json`; si hay cambio descarga con `curl`, `zstd -d`, construye, valida y publica con `gh release create`; en todo caso commitea `state.json` (`checkedAt`, `lastModified`) para mantener el repo activo; fallo ⇒ job rojo y sin publicar.
- [ ] Ejecutar el workflow con `workflow_dispatch`, verificar la release y descargar `manifest-v1.json` + pack comprobando `sha256`.

### Tarea 2: Ejercicios · lógica pura y almacén
**Archivos (Cue):** `src/tools/ejercicios/logic.js`, `pack.js`, `history.js`; `test/ejercicios.test.js`.
**Produce:** `parseManifest(obj) -> manifest | throws` (rechaza `format` ≠ 1 con «actualiza el Launcher»); `installPack({ dir, manifest, gzBuffer }) -> void` (verifica tamaño y sha256, escribe temporal y renombra; si falla conserva lo anterior); `loadPack(dir) -> puzzles[]`; `selectPuzzles(puzzles, { themes, minRating, maxRating, count, exclude:Set, rng }) -> { picked, shortage }`; `toDiagram(p) -> { fen, turn:'w'|'b', solution:[san…] }` (fen tras la primera jugada, que es del rival; solución con chess.js); `THEMES_ES`, `LEVELS`; `history.load/add/clear` (máx. 2000 ids).
- [ ] Tests: manifiesto con formato desconocido; sha256 incorrecto no sustituye la base; `selectPuzzles` sin repetidos, con `exclude` y con menos candidatos que `count` (`shortage > 0`); `toDiagram` en 2 problemas conocidos (bando que mueve y SAN de la solución).
- [ ] Implementar lo anterior; sin red ni Electron en estos archivos.

### Tarea 3: Ejercicios · herramienta (principal, interfaz, PDF)
**Archivos:** `src/tools/ejercicios/{manifest,index,preload,documents}.js`, `renderer/{index.html,app.js,style.css}`.
**Consume:** T2. **Produce:** IPC `ejercicios:state` (sin base / descargando / instalada / actualización disponible), `ejercicios:download` (progreso por evento, cancelar), `ejercicios:remove`, `ejercicios:students` (alumnos del CRM, solo nombre, lector propio mínimo en este archivo si se necesita), `ejercicios:preview`, `ejercicios:pdf`.
- [ ] Manifiesto de la tarjeta (nombre «Ejercicios», descripción y 4–5 features propias, icono y preview SVG en estilo Chedex).
- [ ] Descarga: `https://github.com/Andres-L1/chedex-puzzles/releases/latest/download/manifest-v1.json` y `puzzles-v1.ndjson.gz`; comprobación silenciosa al abrir (fallo = ignorar); progreso y cancelar; instalar con `installPack`.
- [ ] Interfaz: tres estados (sin base con tamaño y fecha, descargando, instalada con fecha + «Actualizar» + «Quitar base»); formulario de ficha (temas en español, nivel, cantidad, título, alumno opcional, soluciones, no repetir con reinicio); vista previa; guardar PDF.
- [ ] PDF con `shared/pdf` (cabecera Chedex, rejilla de tableros SVG con piezas, «Juegan blancas/negras», soluciones en página final). Reutilizar piezas de `crm/renderer/board.js` solo si se pueden importar sin modificarlo; si no, SVG propio.
- [ ] Harness en Electron (patrón de `torneos-ui` en el scratchpad): sin base, descarga desde un servidor local de prueba, ficha + PDF, red caída, sha256 erróneo.

### Tarea 4: Seguimiento · lógica pura y almacén
**Archivos:** `src/tools/seguimiento/{lichess,crm-reader,store}.js`; `test/seguimiento.test.js`.
**Produce:** `parseRatingHistory(json) -> { [perf]: [{ date:'AAAA-MM-DD', rating }] }` (mes base 0); `parseUser(json) -> { perfs:{ [perf]:{ rating, games, prov } } }`; `variation(points, days, todayISO) -> number|null`; `readCrmStudents(file) -> [{ id, name, lichess }]` (solo lectura, activos, usuario validado `^[A-Za-z0-9_-]{2,30}$`); `store`: personas manuales + caché `{ fetchedAt, history, user }` por `id`, atómico.
- [ ] Tests con respuestas reales guardadas como fixtures (la forma verificada: `[{ name:'blitz', points:[[2019,0,4,3117],…] }]`); historial vacío y modalidad ausente → `null`/«sin datos»; `variation` a 30/90 días con huecos.
- [ ] Implementar `fetchLichess(username)` (dos peticiones, de una en una, espera ante 429, errores en español: «Ese usuario no existe», «Lichess no responde») en el proceso principal; usuarios de CRM sin Lichess listados como «sin usuario».

### Tarea 5: Seguimiento · herramienta (principal, interfaz, gráfica, PDF)
**Archivos:** `src/tools/seguimiento/{manifest,index,preload,documents}.js`, `renderer/{index.html,app.js,chart.js,style.css}`.
**Consume:** T4. **Produce:** IPC `seguimiento:list`, `:refresh` (uno/todos, con progreso), `:addManual`, `:setLichess`, `:remove`, `:pdf`.
- [ ] Manifiesto «Seguimiento», icono y preview propios.
- [ ] Lista con ELO actual, variación 30/90 días, mini-gráfica y «datos de hace N días» si hay caché; detalle con gráfica SVG propia (modalidad × rango 3m/6m/1a/todo; actual, máximo, variación); actualizar uno/todos con progreso y error por alumno.
- [ ] Informe PDF para familias (`shared/pdf`): nombre, fecha, gráfica, tabla por modalidad, nota libre del profesor; aviso breve de que el ELO no mide por sí solo el aprendizaje.
- [ ] Harness en Electron con un servidor local que imita Lichess: alumno ok, inexistente, 429, sin red con caché, PDF generado.

### Tarea 6: registro, integración y verificación
**Archivos:** `src/tools/index.js`, `package.json`, `test/roles.test.js` solo si falla por el nº de herramientas (en ese caso se comenta al usuario antes de editarlo).
- [ ] Registrar ambas con `try/catch` por herramienta (si una falla al cargar, se omite y se escribe un aviso en consola, sin afectar a las demás); test nuevo: simular un manifiesto roto y comprobar que el registro sigue funcionando.
- [ ] Añadir `test/ejercicios.test.js` y `test/seguimiento.test.js` al script `test` sin editar los demás; `npm test` verde.
- [ ] Ejecutar los harness de las dos nuevas **y** los de CRM y Torneos; revisión de diff para confirmar que no cambió código ajeno.
- [ ] Subir versión a 1.6.0 (`package.json` y `package-lock.json`), commit, push a `main`, comprobar release `v1.6.0` con sus cuatro instaladores y feeds (como en la 1.5.4), y que Ejercicios descarga el paquete real.
