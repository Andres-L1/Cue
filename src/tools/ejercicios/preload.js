// API de Ejercicios para la interfaz (window.ejercicios). Todo devuelve una promesa con
//   { ok: true, ... }  o  { ok: false, error: 'mensaje en español', code?, canceled?: true }.
//
// «Estado» = { ok, status: 'none'|'downloading'|'installed', meta, remote, remoteError, update, progress: { got, total }|null,
//              used (ids en el historial), themes: [{ id, label, group }], levels: [{ id, label, hint, min, max }], counts: [n] }
//   meta/remote: manifiesto { format, date, count, bytes, sha256 } de la base instalada / de la publicada (null si no se sabe).
//
// state()            → Estado
// download()         → { ok }  progreso por onChange; code 'cancelada' si se canceló. Si falla, la base anterior sigue intacta.
// cancel()           → { ok }
// remove()           → Estado   quita la base (el historial se conserva)
// clearHistory()     → Estado
// students()         → { ok, students: [nombre] }  alumnos activos del CRM, solo lectura ([] si no hay CRM)
// preview(o)         → { ok, items: [{ n, id, img (data:), prompt, rating, solution }], shortage, available }
//   o = { themes: [id], minRating, maxRating, count, title, student, solutions, noRepeat }
// pdf({ open? })     → Estado + { file }   guarda la última vista previa y la añade al historial
// onChange(cb)       cb(Estado) cuando cambia (descarga, comprobación al abrir)
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('ejercicios', {
  state: call('ejercicios:state'),
  download: call('ejercicios:download'),
  cancel: call('ejercicios:cancel'),
  remove: call('ejercicios:remove'),
  clearHistory: call('ejercicios:history:clear'),
  students: call('ejercicios:students'),
  preview: call('ejercicios:preview'),
  pdf: call('ejercicios:pdf'),
  onChange: (cb) => { ipcRenderer.on('ejercicios:changed', (_e, s) => cb(s)); },
});
