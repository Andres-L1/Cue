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
});
