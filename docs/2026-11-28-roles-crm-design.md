# Roles del Launcher + herramienta CRM (diseño, 2026-11-28)

Decisiones del usuario: roles cliente / profesor / admin (alumno queda para más adelante); el profesor tiene un CRM **en local** (sin servidor), con copia de seguridad y restablecer; el CRM es una herramienta del Launcher que abre un panel con todas las secciones.

## 1. Roles (servidor Chedex + Launcher)

- Roles válidos hoy: `cliente` (por defecto, todos los accesos existentes), `profesor`, `admin`. Alumno se añadirá solo ampliando la lista y los `roles` de cada herramienta.
- Visibilidad: Teleprompter, Tablero a vídeo, Carrusel → `['cliente','admin']`. CRM → `['profesor','admin']`. El admin lo ve todo. El profesor no ve las tres primeras.
- El rol lo decide solo el servidor (el admin lo asigna en /admin). Es una etiqueta de visibilidad, no seguridad: el instalador lleva todas las herramientas dentro.

### Contrato servidor ↔ app (no cambiar sin avisar)
- Tabla `chedex_v2_launcher_access`: columna nueva `role TEXT NOT NULL DEFAULT 'cliente'` (migración con `PRAGMA table_info` + `ALTER TABLE`, igual que `specialty` en `server/store.js`). Constante `ROLES = ['cliente','profesor','admin']`.
- `POST /api/launcher/verify` → `{ valid: true, username, role }`. Si la fila no tiene rol, `cliente`.
- `GET /api/launcher` → añade `role` (null si no hay acceso).
- `GET /api/admin/launcher` → cada usuario con `role`.
- `POST /api/admin/launcher` acepta `role` opcional (por defecto `cliente`; valor no válido → 400 «Rol no válido.»).
- `PATCH /api/admin/launcher/<id>` con `{ role }` cambia el rol (404 si no existe, 400 si no válido). Exige admin y `writeAllowed` como el resto.
- App: si `verify` no trae `role` (servidor antiguo) → `cliente`. La app guarda el rol junto a `lastOk` para el modo sin conexión (72 h). Archivo `access.json` antiguo sin rol → `cliente`.
- App: `tools.list(role)` devuelve solo las herramientas de ese rol; `tools.launch(id, role)` rechaza las que no le tocan. Cuando cambia el rol (revalidación cada 4 h o al enfocar), el Launcher actualiza la lista sin reiniciar.

## 2. CRM (herramienta `crm`, ventana propia como las demás)

Datos solo en el equipo del profesor. Sin peticiones de red en la ventana del CRM (CSP `default-src 'self'`; imágenes `data:` permitidas). Nada de estos datos va a logs.

### Almacenamiento
- Un JSON versionado (`{ version: 1, ... }`) en la carpeta de datos del usuario (`app.getPath('userData')/crm/crm.json`). Escritura atómica (archivo temporal + rename). Si el archivo está corrupto: no se pisa; se aparta como `crm.corrupt-<fecha>.json` y se avisa.
- Copias automáticas: una por día de uso, como máximo 7 guardadas (`crm/backups/`), antes de la primera escritura del día.
- **Exportar copia** (diálogo de guardado, `chedex-crm-copia-AAAA-MM-DD.json`) e **Importar/Restablecer** desde una copia exportada o desde una automática. Importar valida el formato y la versión, y antes de reemplazar guarda una copia de seguridad del estado actual. La interfaz avisa de que la copia contiene datos personales y no está cifrada (se guarda en un lugar seguro).

### Modelo (importes en céntimos enteros; fechas locales ISO `YYYY-MM-DD` y horas `HH:MM`)
- `settings`: `{ teacher: string, currency: '€', reminderDays: 21, lowBalance: 1 }`.
- `student`: `{ id, name, lichess, level (texto libre, p. ej. "1450" o "Principiante"), goals, contact (nombre/teléfono del padre o madre, opcional), notes: [{ id, date, text }], active, createdAt }`.
- `lesson` (clase): `{ id, studentId, date, time, minutes, status: 'programada'|'hecha'|'cancelada', note }`.
- `payment` (bono o cobro): `{ id, studentId, date, amount (céntimos), lessons (clases que compra), note }`.
- `task`: `{ id, title, kind: 'posicion'|'partida', fen, pgn, link, note, assigned: [{ studentId, date, done }] }`.
- Saldo del alumno = Σ `payment.lessons` − nº de `lesson` con estado `hecha`.

### Secciones del panel (barra lateral) — todo informativo, nada cobra ni envía
1. **Cuadro de mando** (inicio): alumnos activos, ingresos del mes, horas dadas en el mes, clases de hoy y de la semana, alumnos con saldo bajo; recordatorios y próximas clases en paneles.
2. **Agenda**: calendario mensual/semanal; crear, editar y cambiar de estado cada clase; filtrar por alumno.
3. **Alumnos** (ficha): lista con buscador; ficha con nivel/ELO, objetivos, usuario de Lichess, contacto, notas de progreso con fecha, clases, cobros y tareas de ese alumno.
4. **Cobros**: bonos/cobros por alumno, clases pagadas frente a clases dadas, saldo, aviso de saldo ≤ `lowBalance`.
5. **Tareas**: biblioteca de posiciones (FEN) o partidas (PGN/enlace) y asignación a alumnos; marcar como hecha. Un FEN muestra tablero pequeño (reutilizar `src/tools/carousel/position.js` si encaja sin modificarlo).
6. **Recordatorios** (calculados, no se guardan): alumno activo sin clase hecha ni programada en `reminderDays` días; saldo ≤ `lowBalance` con clases ya dadas; clases programadas ya pasadas sin marcar.
7. **Informes (PDF)**: dos informes en A4 con estilo Chedex (marca, paleta oscura y naranja `#ee7b30`/rojo `#e11d2e`, DM Sans según `src/shared/theme.css`). *Gestión*: todos los alumnos con nivel, clases hechas, saldo, cobrado y ingresos del periodo. *Progreso por alumno* (para el alumno o sus padres): ficha, objetivos, notas de progreso, clases hechas, tareas; los importes salen solo si se marca «Incluir cobros». Generados con `webContents.printToPDF` de una ventana oculta y guardados con diálogo.
8. **Copia de seguridad** (en Ajustes): exportar, importar/restablecer, lista de copias automáticas, datos del profesor (nombre para el PDF), días de recordatorio.

### Objetivos / no objetivos
- Sí: robusto con datos reales (nombres con acentos, alumnos sin Lichess, sin clases, muchos alumnos), teclado y lectura clara, mismo estilo visual que el Launcher.
- No (ahora): sincronización entre equipos, servidor, cobros reales, envío de correos, cifrado de la copia, abrir tareas en Tablero a vídeo/Carrusel, rol alumno.

### Verificación exigida
- Lógica pura (`crm/logic.js` o similar, UMD) con tests en `node test/*.test.js` (`npm test`): saldo, recordatorios, estadísticas, validación/migración/importación, casos límite.
- Prueba real en Electron (harness) del flujo completo: crear alumno, clases, cobro, saldo, tarea, exportar copia, borrar, restablecer, PDF generado y abierto.

## API del núcleo (implementada, 2026-11-28)

Archivos: `src/tools/crm/{manifest,index,preload,logic,store,report}.js`, `report.html` (página vacía para el PDF) y `renderer/index.html` (provisional). Contrato completo en el comentario inicial de `src/tools/crm/preload.js`; resumen:

- La interfaz usa `window.crm` (sin `fs` ni `ipcRenderer`). Toda llamada devuelve `{ ok: true, ... }` o `{ ok: false, error, canceled? }` con el error en español.
- **Estado** = `{ ok, data, stats, reminders, balances, today, warning }`. `stats` = `CrmLogic.stats`, `reminders` = `CrmLogic.reminders`, `balances[studentId]` = `{ paid, done, balance, charged }`; `warning` avisa de un archivo dañado apartado.
- `get()` → Estado. `save(m)` → Estado + `{ id }`, con `m` = `{ kind: 'students'|'lessons'|'payments'|'tasks', op: 'upsert', item }` (sin `id` crea; con `id` fusiona, sirve para cambios parciales como `{ id, status: 'hecha' }`), `{ kind, op: 'delete', id }` (borrar un alumno borra sus clases, cobros y asignaciones) o `{ kind: 'settings', op: 'set', item }`. Si no es válido no se guarda nada.
- `position(text)` → `{ fen }` (FEN o PGN, reutiliza `carousel/position.js`). `openLink(url)` abre un enlace http(s) fuera.
- `backup.export()` → `{ file }`; `backup.import()` y `backup.restore(name)` → Estado (validan y guardan antes una copia `previa-…`); `backup.list()` → `{ backups: [{ name, kind: 'diaria'|'previa', date, size }] }`.
- `report({ kind: 'gestion'|'progreso', studentId?, from?, to?, includePayments?, open? })` → `{ file }`.
- La interfaz puede cargar `<script src="../logic.js">` (global `CrmLogic`): fechas (`weekDays`, `monthGrid`, `addDays`, `todayISO`), dinero (`parseEuros` → céntimos, `formatEuros`), `lessonsBetween`, `balances`.

Decisiones tomadas al implementar:
- Copias: `backups/diaria-AAAA-MM-DD.json` (máx. 7) y `backups/previa-AAAA-MM-DD-HHMMSS.json` (máx. 7, antes de importar o restablecer).
- Un archivo dañado, con un registro no válido o de una versión más nueva se aparta como `crm.corrupt-<fecha-hora>.json` y se empieza vacío con aviso; nunca se corrigen registros en silencio.
- Saldo bajo (cuadro y recordatorio): alumno activo con al menos una clase hecha y saldo ≤ `lowBalance`. «Sin clase»: activo, sin clase hecha en los últimos `reminderDays` días (contando desde el alta) y sin clase programada en los próximos `reminderDays`.
- El informe de progreso no incluye el contacto ni las notas de cada clase (pueden ser internas). Cabecera oscura con la marca y cuerpo claro para que se pueda imprimir.
- La ventana del CRM y la de los informes usan una sesión propia en memoria (`partition: 'crm'`) que cancela toda petición que no sea `file:`/`data:`, además de la CSP.

## v1.5.1 (2026-11-28)

Mismo archivo de datos (`version: 1`). Contrato en el comentario de `src/tools/crm/preload.js`.

- **Compatibilidad hacia delante**: el lector conserva sin error los campos desconocidos de la raíz, `settings`, alumnos (y sus notas), clases, cobros y tareas (y sus asignaciones), también al guardar e importar. Los campos conocidos se siguen validando igual de estrictos (uno inválido aparta el archivo). Solo `version` > 1 se trata como «versión más nueva». Así una 1.5.x posterior puede añadir campos opcionales sin subir `version`.
- **Clases recurrentes**: una serie genera clases concretas con `seriesId` (opcional; los archivos antiguos no lo tienen). Días de la semana, hora, duración, inicio y fin por fecha o por número (máx. 52 fechas por serie, contando las que ya existían). No duplica una clase del alumno a la misma fecha y hora. Vista previa antes de crear. Al editar o borrar una clase de una serie se elige «Solo esta» o «Esta y las siguientes»; en lote nunca se tocan las ya hechas y la fecha solo cambia en la clase editada.
- **Hojas de ejercicios (PDF)**: desde Tareas, hasta 12 posiciones FEN; tablero en HTML con las piezas locales de Tablero a vídeo, girado hacia el bando que mueve; título, alumno opcional, fecha y página opcional de soluciones (nota de cada tarea). FEN no válida → error antes de generar. Módulo `documents.js`, que reutiliza `report.js`, `report.html` y `carousel/position.js` sin modificarlos.
- **Recibos (PDF)**: botón «Recibo» en cada cobro. Nº = `AAAAMMDD-NN` (orden del cobro entre los de ese día, en el orden del archivo; si se borra uno anterior del mismo día, los siguientes cambian de número). Saldo tras el cobro = clases pagadas hasta ese cobro − clases hechas hasta su fecha. Pie: «Documento informativo, no es una factura». No se guarda nada.
- **Calendario (.ics)**: RFC 5545 con hora flotante (sin zona), CRLF, plegado a 75 octetos, UID `<id>@crm.chedex.app`. Próximos 90 días o fechas elegidas; respeta el filtro de alumno de la Agenda. Sin contactos ni notas; canceladas como `STATUS:CANCELLED`.
- **Avisos del sistema**: `settings.notifyMinutes` (0–240, por defecto 10; 0 = sin avisos). Solo con la ventana del CRM abierta: resumen de las clases que quedan hoy la primera vez que se abre cada día y un aviso N minutos antes de cada clase programada. Texto con hora y nombre, nunca contacto.
- Tests: `test/crm-v151.test.js` (fines de mes y año, bisiesto, cambio de hora, acentos, listas vacías, compatibilidad hacia delante).

## v1.5.2 (2026-11-28)

Sección «Plan de estudio» según `docs/2026-11-28-plan-estudio-design.md`. Mismo archivo (`version: 1`); campos opcionales `plans`, `student.plan` y `settings.stallDays` (los conserva la 1.5.1 por la regla de campos desconocidos). Contrato en el comentario de `src/tools/crm/preload.js`.

- Tres plantillas de fábrica en `logic.js` (principiante, intermedio, avanzado; bloques Tácticas, Finales, Aperturas y Estrategia) con ids de tema estables y únicos (`pri-tac-1`…). Copiar una plantilla o duplicar un plan conserva los ids de tema, que es como «Añadir los temas nuevos del plan» sabe qué tiene ya cada alumno.
- Decisiones: `updated` cambia con el estado o la nota del tema (no al vincular tareas); «estancado» solo cuenta alumnos activos y se cumple con `stallDays` días o más; «Próximo tema» prefiere el primero `en curso` y, si no hay, el primer `pendiente`. El plan entra en el informe de progreso con su estado actual (no depende del periodo).
- Vínculos colgantes: la 1.5.1 puede borrar una tarea vinculada y dejar su `taskId` en un tema. Al leer o importar, la 1.5.2 descarta sin error esos `taskIds` inexistentes (reparación segura) y conserva el resto; el archivo nunca se aparta por esto. Al guardar desde la app, vincular una tarea inexistente sigue siendo error. El resto de la validación estricta no cambia.
- Tests: `test/crm-v152.test.js`; el lector de la 1.5.1 es `test/fixtures/crm-logic-1.5.1.js` (copia de `git show 26d552f:src/tools/crm/logic.js`, comprobada si hay git).
