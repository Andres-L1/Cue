// API del núcleo del CRM para la interfaz (window.crm). Todo devuelve una promesa con
//   { ok: true, ... }  o  { ok: false, error: 'mensaje en español', canceled?: true }  (canceled = el usuario cerró el diálogo).
//
// «Estado» = { ok, data, stats, reminders, balances, today, warning }
//   data: { version, settings, students, lessons, payments, tasks } (modelo del diseño; importes en céntimos)
//   stats: L.stats(data, today) · reminders: L.reminders(data, today) · balances: { [studentId]: { paid, done, balance, charged } }
//   warning: texto si al abrir se apartó un archivo dañado ('' si no).
//
// get()                       → Estado
// save(m)                     → Estado + { id }   m = { kind: 'students'|'lessons'|'payments'|'tasks', op: 'upsert', item }
//                                                  | { kind, op: 'delete', id }  | { kind: 'settings', op: 'set', item: { ...cambios } }
//                                upsert sin item.id crea; con id fusiona (cambios parciales). Borrar alumno borra sus clases,
//                                cobros y asignaciones. Si no es válido: { ok: false, error } y no se guarda nada.
// position(text)              → { ok, fen }        FEN o PGN → FEN final (para dibujar el tablero de una tarea)
// openLink(url)               → { ok }             abre un enlace http(s) en el navegador del sistema
// backup.export()             → { ok, file }       diálogo de guardado (chedex-crm-copia-AAAA-MM-DD.json)
// backup.import()             → Estado             diálogo para elegir una copia; valida y guarda antes una copia «previa»
// backup.list()               → { ok, backups: [{ name, kind: 'diaria'|'previa', date (ISO), size }] }  (más reciente primero)
// backup.restore(name)        → Estado             restablece una copia de backup.list(); guarda antes una «previa»
// report(opts)                → { ok, file }       PDF con diálogo de guardado.
//                                opts = { kind: 'gestion'|'progreso', studentId? (progreso), from?, to? ('AAAA-MM-DD', vacío = sin límite),
//                                         includePayments? (progreso), open? (abrir el PDF al terminar) }
//
// v1.5.1 (mismo archivo de datos, version 1; campos nuevos opcionales):
// Compatibilidad hacia delante: los campos desconocidos (raíz, settings, alumnos, clases, cobros, tareas) se conservan al leer,
//                                guardar e importar; los conocidos se validan igual. Solo version > 1 se rechaza como «más nueva».
// save({ kind: 'lessons', op: 'series', item })  → Estado + { id: seriesId, created, skipped }
//                                item = { studentId, weekdays: [1..7] (lunes 1), time, minutes, start, until? | count? (máx. 52), note? }
//                                Crea clases concretas con el mismo seriesId; no duplica una clase del alumno a la misma fecha y hora.
//                                Vista previa sin guardar: CrmLogic.planSeries(data, item) → { dates, skipped, truncated }.
// save({ kind: 'lessons', op: 'delete', id, scope: 'following' })   → Estado + { count }  esta y las siguientes de la serie (nunca las hechas)
// save({ kind: 'lessons', op: 'upsert', item, scope: 'following' }) → copia a las siguientes no hechas los campos cambiados
//                                (hora, duración, estado salvo «hecha», nota). La fecha solo cambia en esta.
// settings.notifyMinutes      0–240 (por defecto 10; 0 = sin avisos del sistema). Avisos: resumen al abrir el CRM cada día y
//                                N minutos antes de cada clase, solo con la ventana del CRM abierta (los gestiona el proceso principal).
// sheet(opts)                 → { ok, file }       hoja de ejercicios en PDF. opts = { taskIds: [1..12 tareas con FEN], title?, studentId?,
//                                                  solutions? (página con la nota de cada tarea), open? }. FEN no válida → error.
// receipt({ paymentId, open? }) → { ok, file }     recibo informativo en PDF (nº = fecha + orden del cobro ese día; no se guarda)
// ics({ from?, to?, studentId? }) → { ok, file, count }  agenda a .ics (RFC 5545, hora flotante). Sin fechas = próximos 90 días.
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('crm', {
  get: call('crm:data:get'),
  save: call('crm:data:save'),
  position: call('crm:position'),
  openLink: call('crm:open-link'),
  backup: {
    export: call('crm:backup:export'),
    import: call('crm:backup:import'),
    list: call('crm:backup:list'),
    restore: call('crm:backup:restore'),
  },
  report: call('crm:report:pdf'),
  sheet: call('crm:sheet:pdf'),
  receipt: call('crm:receipt:pdf'),
  ics: call('crm:ics:export'),
});
