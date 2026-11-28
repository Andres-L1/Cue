// API de solo lectura para la ventana de proyección (window.proyeccion).
// get()            → { ok, tournament|null, view|null, settings: { id, mode, theme, timer: { running, endsAt, left, total }, now } }
// onUpdate(cb)     → cb(mismo objeto) cada vez que cambian los datos o los ajustes de la proyección.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('proyeccion', {
  get: () => ipcRenderer.invoke('torneos:projection:get'),
  onUpdate: (cb) => { ipcRenderer.on('torneos:projection:update', (_e, payload) => cb(payload)); },
});
