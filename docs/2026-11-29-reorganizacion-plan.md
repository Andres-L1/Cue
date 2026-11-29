# Reorganización del Launcher (1.7.0) — plan

**Objetivo:** dividir los archivos grandes y quitar duplicación **sin cambiar comportamiento**. Ninguna función nueva.
**Regla:** una tarea = un commit; `npm test` y la comprobación de interfaz deben pasar antes de la siguiente. Si algo falla, se revierte esa tarea sola.
**Origen:** auditoría del 2026-11-29 (informes de núcleo/herramientas antiguas y de CRM/Torneos/Ejercicios/Seguimiento).

## Riesgos conocidos
- Los dos `renderer/app.js` son un IIFE con estado compartido en closure (`S`, `view`, `ui`, helpers). Partirlos obliga a pasar ese estado por un objeto común; un descuido da errores solo visibles al usar la pantalla, no en `npm test`.
- `crm/logic.js` se carga en el proceso principal (`require`) **y** en la ventana (`<script>`), con un wrapper UMD. Al dividirlo hay que mantener los dos modos de carga.
- No hay prueba automática de la interfaz del CRM (sí hay arneses de Electron para Ejercicios, Seguimiento y Torneos, fuera del repo). Sin ese arnés, partir el CRM va a ciegas.

## Tareas (de menor a mayor riesgo)

### T0 — Red de seguridad (antes de tocar nada)
- Crear arneses de Electron para CRM y Torneos que recorran las pantallas principales (inicio, alumnos/ficha, plan de estudio, hoja de ejercicios; asistente, jugadores, rondas, exportar) y comprueben que no hay errores de consola ni elementos clave ausentes. Guardarlos en `test/ui/` (se ejecutan a mano, no en `npm test`).
- Captura de la lista de IPC y de `window.crm`/`window.torneos`: mismos canales antes y después.
- **Hecho cuando:** los arneses pasan sobre el código actual.

### T1 — Utilidades repetidas → `src/shared/util.js`
- `slug` y `todayISO`, hoy definidos 4 veces (crm, ejercicios, seguimiento, torneos). Un único módulo con pruebas.
- Cuidado: `crm/logic.js` y `torneos/logic.js` también corren en el navegador; si usan su propio `todayISO`, no se mueven (solo las copias del proceso principal).

### T2 — `shared/json-store.js`
- `crm/store.js` y `torneos/store.js` son casi idénticos (~110 líneas): carga, `.corrupt-*`, copias diarias, `writeAtomic` con `fsync`. Extraer lo común; cada herramienta conserva su esquema (`VERSION`, `normalize`).
- Seguimiento usa su propio `writeAtomic`: reutilizar la parte de escritura atómica sin añadirle copias.
- Pruebas existentes de CRM/Torneos deben pasar sin cambios; añadir prueba de «archivo de versión más nueva» (hoy se aparta como dañado: queda como está, solo se documenta).

### T3 — Arranque común de ventanas (`src/shared/tool-window.js`)
- Repetido en 7 herramientas: ventana única, icono, menú, `setWindowOpenHandler`, `will-navigate`, `sandbox`, `setupIpc` con `ipcReady`, `handle()` con comprobación de remitente.
- Primero migrar las 3 más simples (Teleprompter, Tablero a vídeo, Carrusel), probar en Electron real; después CRM, Torneos, Ejercicios, Seguimiento una a una.

### T4 — `crm/logic.js` (665 líneas) → módulos
- `crm/logic/` con: `dates.js`, `money.js`, `validate.js` (`clean*`), `plans.js` (planes de estudio), `series.js`, `reports.js`, `notices.js`, `mutations.js`; `crm/logic.js` queda como fachada que reexporta **la misma API** (mismo `module.exports`/`window.CrmLogic`).
- Con navegador: cada módulo por `<script>` en orden en `renderer/index.html`.
- **Hecho cuando:** `Object.keys(api)` es idéntico antes y después y los 4 tests del CRM pasan.

### T5 — `crm/renderer/app.js` (1.078 líneas) → archivos
- Núcleo (estado, `call`, `render`, `go`, índices) queda en `app.js`; contexto compartido en `window.CrmApp = { get S(), ui, ... }`.
- Mover a archivos propios: plan de estudio (l. 581–830), diálogos de hoja/ics/ajustes (l. 846–1060), diálogos de edición (l. 114–330).
- Verificar con el arnés de T0 tras cada archivo movido.

### T6 — `torneos/renderer/app.js` (835 líneas) → archivos
- Separar el asistente (l. 118–335) y proyección/exportar/copias (l. 716–818). Mismo método que T5.

### T7 — Pequeñas deudas
- `tools/index.js`: registrar todas las herramientas con `load()` tolerante (hoy solo las dos nuevas); el CRM y Torneos ya no pueden impedir que el launcher arranque.
- Mover `board-video/pgn.js` a `src/shared/` (el Carrusel importa de otra herramienta).
- Renombrar `L.ROLES` del Carrusel (choca de nombre con los roles de acceso).
- Partir `test/logic.test.js` por módulo.
- Unificar el lector de CRM de Seguimiento con `shared/crm-students.js` **solo si** no hay que tocar este último (Seguimiento debe seguir independiente).

## Fuera de alcance
- Funciones nuevas; cambios de diseño; fsync/instancia única (ya hechos en 1.6.2).
- Migración a Rust/Tauri (largo plazo, aparte).

## Entrega
Versión 1.7.0 solo cuando T0–T7 pasen `npm test` + arneses. Si alguna tarea se complica, se publica lo ya verificado y el resto queda para la siguiente versión.
