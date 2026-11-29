// Puente de Seguimiento. Todas las llamadas devuelven { ok, … } o { ok: false, error }.
// list()                    → { people: [{ id, name, lichess, source: 'crm'|'manual', cache|null }], today, warning, busy }
// refresh(ids | 'all')      → igual que list() + { errors: { id: mensaje }, refreshed }
// addManual({ name, lichess }), setLichess({ id, lichess }), remove(id) → igual que list()
// pdf({ id, perf, range, note }) → { file } | { canceled }
// onProgress(cb)            → cb({ done, total, id?, name? }) mientras se actualiza
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch) => (...args) => ipcRenderer.invoke(ch, ...args);

contextBridge.exposeInMainWorld('seguimiento', {
  list: call('seguimiento:list'),
  refresh: call('seguimiento:refresh'),
  addManual: call('seguimiento:addManual'),
  setLichess: call('seguimiento:setLichess'),
  remove: call('seguimiento:remove'),
  pdf: call('seguimiento:pdf'),
  onProgress: (cb) => { ipcRenderer.on('seguimiento:progress', (_e, p) => cb(p)); },
});
