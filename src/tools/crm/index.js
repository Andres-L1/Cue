const { app, BrowserWindow, ipcMain, dialog, session, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const L = require('./logic');
const { createStore } = require('./store');
const report = require('./report');
const { finalFen } = require('../carousel/position');

// Sesión propia en memoria para el CRM y sus informes: se bloquea toda petición que no sea a archivos locales.
const PARTITION = 'crm';
let win = null;
let store = null;

function state(extra) {
  const data = store.get(), today = L.todayISO();
  return { ok: true, data, stats: L.stats(data, today), reminders: L.reminders(data, today), balances: L.balances(data), today, warning: store.warning(), ...extra };
}

// Los canales IPC son del proceso, no de la ventana: se registran una sola vez.
// Solo responden a la ventana del CRM; los errores llegan como { ok: false, error } (sin datos a los logs).
let ipcReady = false;
function setupIpc() {
  if (ipcReady) return;
  ipcReady = true;
  store = createStore(path.join(app.getPath('userData'), 'crm'));
  const ses = session.fromPartition(PARTITION);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/i.test(d.url) }));
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));

  const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...args) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return { ok: false, error: 'Ventana no autorizada.' };
    try { return await fn(...args); } catch (err) { return { ok: false, error: err.message }; }
  });
  const today = () => L.todayISO();

  handle('crm:data:get', () => state());
  handle('crm:data:save', (m) => state({ id: store.mutate(m).id }));
  handle('crm:position', (text) => ({ ok: true, fen: finalFen(text) }));
  handle('crm:open-link', async (url) => {
    if (!/^https?:\/\/\S+$/i.test(String(url))) throw new Error('El enlace no es válido.');
    await shell.openExternal(String(url));
    return { ok: true };
  });

  handle('crm:backup:export', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Exportar copia del CRM', defaultPath: `chedex-crm-copia-${today()}.json`, filters: [{ name: 'Copia del CRM', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    store.exportTo(filePath);
    return { ok: true, file: filePath };
  });
  handle('crm:backup:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Importar copia del CRM', properties: ['openFile'], filters: [{ name: 'Copia del CRM', extensions: ['json'] }],
    });
    if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
    store.importFrom(filePaths[0]);
    return state();
  });
  handle('crm:backup:list', () => ({ ok: true, backups: store.list() }));
  handle('crm:backup:restore', (name) => { store.restore(name); return state(); });

  handle('crm:report:pdf', async (o) => {
    const data = store.get();
    const opts = report.checkOpts(o, data);
    const html = report.buildHtml(data, opts);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Guardar informe', defaultPath: report.fileName(data, opts), filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const pdf = await report.toPdf(html, PARTITION);
    try { await fs.writeFile(filePath, pdf); } catch { throw new Error('No se pudo guardar el PDF en esa ubicación. Elige otra.'); }
    if (o && o.open === true) shell.openPath(filePath);
    return { ok: true, file: filePath };
  });
}

function open() {
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
  setupIpc();

  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 980, minHeight: 640,
    backgroundColor: '#0a0a0b', title: 'Chedex · CRM', icon: path.join(__dirname, '..', '..', '..', 'build', 'icon.png'), autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('closed', () => { win = null; });
}

module.exports = { open };
