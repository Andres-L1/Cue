const { app, BrowserWindow, ipcMain, dialog, session } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const S = require('./lichess');
const { readCrmStudents } = require('./crm-reader');
const { createStore, listPeople } = require('./store');
const docs = require('./documents');
const report = require('../../shared/pdf'); // toPdf común

// Sesión propia de la ventana y de sus PDF: se bloquea toda petición que no sea a archivos locales.
// Lichess se consulta solo desde este proceso (fetch de Node), de una en una.
const PARTITION = 'seguimiento';
const ICON = path.join(__dirname, '..', '..', '..', 'build', 'icon.png');
const PAUSE = 1000; // entre alumnos, para no cargar a Lichess
let win = null;
let store = null;
let busy = false;

const crmFile = () => path.join(app.getPath('userData'), 'crm', 'crm.json');
const people = () => listPeople(readCrmStudents(crmFile()), store.get());
const state = (extra) => ({ ok: true, people: people(), today: S.todayISO(), warning: store.warning(), busy, ...extra });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

let ipcReady = false;
function setupIpc() {
  if (ipcReady) return;
  ipcReady = true;
  store = createStore(path.join(app.getPath('userData'), 'seguimiento'));
  const ses = session.fromPartition(PARTITION);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/i.test(d.url) }));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...args) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return { ok: false, error: 'Ventana no autorizada.' };
    try { return await fn(...args); } catch (err) { return { ok: false, error: err.message }; }
  });

  handle('seguimiento:list', () => state());

  // ids: lista de ids o 'all'. Avisa del progreso con 'seguimiento:progress'. Un error no detiene a los demás.
  handle('seguimiento:refresh', async (ids) => {
    if (busy) throw new Error('Ya se están actualizando los datos.');
    const targets = people().filter((p) => p.lichess && (ids === 'all' || (Array.isArray(ids) && ids.includes(p.id))));
    if (!targets.length) throw new Error('No hay alumnos con usuario de Lichess que actualizar.');
    busy = true;
    const errors = {};
    const send = (o) => { if (win && !win.isDestroyed()) win.webContents.send('seguimiento:progress', { total: targets.length, ...o }); };
    try {
      for (let i = 0; i < targets.length; i++) {
        const p = targets[i];
        send({ done: i, id: p.id, name: p.name });
        try {
          const r = await S.fetchLichess(p.lichess);
          store.setCache(p.id, { username: p.lichess, fetchedAt: new Date().toISOString(), history: r.history, user: { perfs: r.user.perfs } });
        } catch (err) { errors[p.id] = err.message; }
        if (i < targets.length - 1) await wait(PAUSE);
      }
      send({ done: targets.length });
    } finally { busy = false; }
    return state({ errors, refreshed: targets.length });
  });

  handle('seguimiento:addManual', (v) => { const m = store.addManual(v || {}); return state({ id: m.id }); });
  handle('seguimiento:setLichess', (v) => { store.setLichess(v && v.id, v && v.lichess); return state(); });
  handle('seguimiento:remove', (id) => { store.remove(id); return state(); });

  // o = { id, perf, range, note }
  handle('seguimiento:pdf', async (o) => {
    const person = people().find((p) => p.id === (o && o.id));
    if (!person) throw new Error('Ese alumno ya no existe.');
    const doc = docs.build(person, { perf: o.perf, range: o.range, note: o.note, today: S.todayISO() }); // sin datos → error antes del diálogo
    const { canceled, filePath } = await dialog.showSaveDialog(win, { title: doc.title, defaultPath: doc.file, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const pdf = await report.toPdf(doc.html, PARTITION);
    try { await fs.writeFile(filePath, pdf); } catch { throw new Error('No se pudo guardar el PDF en esa ubicación. Elige otra.'); }
    return { ok: true, file: filePath };
  });
}

function open() {
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
  setupIpc();
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    backgroundColor: '#0a0a0b', title: 'Chedex · Seguimiento', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('closed', () => { win = null; });
}

module.exports = { open };
