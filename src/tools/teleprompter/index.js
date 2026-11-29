const { globalShortcut, Notification, ipcMain } = require('electron');
const { reuse, createWindow, once } = require('../../shared/tool-window');

const SHORTCUT = 'CommandOrControl+Shift+T';
let win = null;

function applyOnTop(value) {
  win.setAlwaysOnTop(value, 'screen-saver'); // por encima incluso de apps a pantalla completa
  if (process.platform === 'darwin') win.setVisibleOnAllWorkspaces(value, { visibleOnFullScreen: true });
  win.webContents.send('on-top-changed', value);
}

const setupIpc = once(() => {
  ipcMain.on('teleprompter:script-ready', () => {
    if (!Notification.isSupported()) return;
    new Notification({
      title: 'Teleprompter · Guion listo',
      body: 'Pulsa Espacio para empezar. Ctrl+Mayús+T pausa desde cualquier ventana.',
    }).show();
  });
  ipcMain.on('teleprompter:set-on-top', (_e, v) => { if (win) applyOnTop(Boolean(v)); });
  ipcMain.on('teleprompter:set-opacity', (_e, v) => {
    const n = Number(v); // 0 es válido (se queda en el mínimo 0.3); solo lo no numérico vuelve a 1
    if (win) win.setOpacity(Number.isFinite(n) ? Math.min(1, Math.max(0.3, n)) : 1);
  });
});

function open() {
  if (reuse(win)) return;
  setupIpc();

  win = createWindow(__dirname, { width: 960, height: 680, minWidth: 520, minHeight: 420, title: 'Chedex · Teleprompter' });
  win.webContents.on('did-finish-load', () => applyOnTop(true));

  // El atajo global solo existe mientras el teleprompter está abierto.
  const ok = globalShortcut.register(SHORTCUT, () => {
    if (win && !win.isDestroyed()) win.webContents.send('toggle-pause');
  });
  if (!ok) console.warn(`No se pudo registrar ${SHORTCUT} (¿lo usa otra app?)`);

  win.on('closed', () => { globalShortcut.unregister(SHORTCUT); win = null; });
}

module.exports = { open };
