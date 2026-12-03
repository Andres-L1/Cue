// API del núcleo de Torneos para la interfaz (window.torneos). Todo devuelve una promesa con
//   { ok: true, ... }  o  { ok: false, error: 'mensaje en español', code?, canceled?: true }  (canceled = el usuario cerró el diálogo).
//   code: 'pendientes' (faltan resultados de la ronda actual) · 'completo' (ya no quedan rondas por generar).
//
// «Estado» = { ok, data, views, today, warning, projection }
//   data: { version: 1, tournaments: [torneo] }   (modelo de docs/2026-11-28-torneos-design.md; la planificación de rondas va en
//         torneo.roundsPlan = { total, minutesEach } porque torneo.rounds es la lista de rondas jugadas del contrato del motor)
//   views: { [torneoId]: { pending, standings: [{ rank, id, name, rating, active, points, tiebreaks }], bracket, podium: [ids], error } }
//   warning: texto si al abrir se apartó un archivo dañado ('' si no; sigue tras reiniciar hasta dismissWarning())
//   readOnly: archivo de una versión más nueva (guardar da error «Actualiza el Launcher») · projection: { id, mode, theme, timer, open, now }
//
// get()                  → Estado
// save(m)                → Estado + extras de la operación. m = { op, id?, ... }:
//   { op: 'create', item }                         → + { id }   item = { name, when, format, pace, roundsPlan, capacity, options }
//   { op: 'update', id, item }                     cambios parciales (formato bloqueado si hay rondas; cerrado: solo name y when)
//   { op: 'delete', id }
//   { op: 'addPlayer', id, item: { name, rating?, fideId? } }         → + { playerId }  (nombre repetido sin tildes/mayúsculas → error)
//   { op: 'importPlayers', id, text }              → + { added, skipped: [{ name, reason: 'repetido'|'sin plaza' }], errors: [{ line, text, reason }] }
//   { op: 'importStudents', id, items: [{ name, rating }] } → + { added, skipped }  (mismo camino que añadir a mano)
//   { op: 'editPlayer', id, playerId, item }  · { op: 'removePlayer', id, playerId } (solo si no ha jugado)
//   { op: 'setActive', id, playerId, active }  · { op: 'toggleBye', id, playerId, round } (suizo, rondas futuras)
//   { op: 'generateRound', id }                    → + { round }  (code 'pendientes' si faltan resultados)
//   { op: 'setResult', id, round, board, result }  result: '1-0'|'0-1'|'1/2-1/2'|'+--'|'--+'|'-/-'|null
//   { op: 'undoRound', id } · { op: 'close', id } · { op: 'reopen', id }
// backup.export()        → { ok, file }       diálogo de guardado (chedex-torneos-copia-AAAA-MM-DD.json)
// backup.import()        → Estado             valida y guarda antes una copia «previa»
// backup.list()          → { ok, backups: [{ name, kind: 'diaria'|'previa', date, size }] }
// backup.restore(name)   → Estado             guarda antes una «previa»
// pdf({ kind: 'cartel'|'mesas'|'clasificacion'|'acta', id, round?, open? }) → { ok, file }
// csv({ id })            → { ok, file }       clasificación en CSV (; y UTF-8 con BOM)
// projection.open(id)    → { ok, projection } abre (o muestra) la ventana de proyección con ese torneo
// projection.set({ mode?: 'auto'|'ronda'|'clasificacion'|'podio', theme?: 'oscuro'|'claro', timer?: 'start'|'pause'|'reset', minutes? })
// crmStudents()          → { ok, students: [{ name, rating|null, lichess }] } alumnos activos del CRM, solo lectura
//                          (sin archivo, dañado o vacío → error «No hay alumnos del CRM en este equipo.»)
// onProjectionClosed(cb) aviso cuando el usuario cierra la ventana de proyección
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('torneos', {
  get: call('torneos:data:get'),
  save: call('torneos:data:save'),
  dismissWarning: call('torneos:warning:dismiss'),
  backup: {
    export: call('torneos:backup:export'),
    import: call('torneos:backup:import'),
    list: call('torneos:backup:list'),
    restore: call('torneos:backup:restore'),
    delete: call('torneos:backup:delete'),
  },
  pdf: call('torneos:pdf'),
  csv: call('torneos:csv'),
  crmStudents: call('torneos:crm:students'),
  projection: {
    open: call('torneos:projection:open'),
    set: call('torneos:projection:set'),
  },
  onProjectionClosed: (cb) => { ipcRenderer.on('torneos:projection:closed', () => cb()); },
});
