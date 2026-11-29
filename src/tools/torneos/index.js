const { app, BrowserWindow, ipcMain, dialog, session, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const L = require('./logic');
const E = require('./engine-adapter');
const { createStore } = require('./store');
const docs = require('./documents');
const report = require('../../shared/pdf'); // toPdf común
const crmStudents = require('../../shared/crm-students');

// Sesión propia en memoria para Torneos, su proyección y sus PDF: se bloquea toda petición que no sea a archivos locales.
const PARTITION = 'torneos';
const ICON = path.join(__dirname, '..', '..', '..', 'build', 'icon.png');
let win = null;
let proj = null;
let store = null;

// Ajustes de la proyección (solo en memoria): qué torneo, qué se ve, tema y cuenta atrás de la ronda.
const P = { id: null, mode: 'auto', theme: 'oscuro', timer: { running: false, endsAt: 0, left: 0, total: 0 } };
const MODES = ['auto', 'ronda', 'clasificacion', 'podio'];

const views = (data) => Object.fromEntries(data.tournaments.map((t) => [t.id, L.view(t, E)]));
const projState = () => ({ ...P, open: Boolean(proj && !proj.isDestroyed()), now: Date.now() });
function state(extra) {
  const data = store.get();
  return { ok: true, data, views: views(data), today: L.todayISO(), warning: store.warning(), projection: projState(), ...extra };
}
function projPayload() {
  const t = P.id && store.get().tournaments.find((x) => x.id === P.id);
  return { ok: true, tournament: t || null, view: t ? L.view(t, E) : null, settings: projState() };
}
function pushProjection() {
  if (proj && !proj.isDestroyed()) proj.webContents.send('torneos:projection:update', projPayload());
}

// Los canales IPC son del proceso, no de la ventana: se registran una sola vez.
// Solo responden a la ventana de Torneos (y la proyección solo a su canal de lectura). Errores como { ok: false, error, code? }.
let ipcReady = false;
function setupIpc() {
  if (ipcReady) return;
  ipcReady = true;
  store = createStore(path.join(app.getPath('userData'), 'torneos'), { engine: E });
  const ses = session.fromPartition(PARTITION);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/i.test(d.url) }));
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'fullscreen')); // solo pantalla completa en la proyección

  const handle = (ch, fn, allowProjection) => ipcMain.handle(ch, async (e, ...args) => {
    const okSender = (win && !win.isDestroyed() && e.sender === win.webContents) || (allowProjection && proj && !proj.isDestroyed() && e.sender === proj.webContents);
    if (!okSender) return { ok: false, error: 'Ventana no autorizada.' };
    try { return await fn(...args); } catch (err) { return { ok: false, error: err.message, code: err.code }; }
  });
  const today = () => L.todayISO();
  const changed = (r) => { pushProjection(); return r; };

  handle('torneos:data:get', () => state());
  handle('torneos:data:save', (m) => {
    const r = store.mutate(m);
    const { data, ...extra } = r;
    if (m && m.op === 'delete' && P.id === m.id) P.id = null;
    // Al cerrar, reabrir o cambiar de ronda la cuenta atrás se para y se limpia (al cerrar desaparece de la proyección).
    if (m && P.id === m.id && ['close', 'reopen', 'generateRound', 'undoRound'].includes(m.op)) P.timer = { running: false, endsAt: 0, left: 0, total: 0 };
    return changed(state(extra));
  });

  // Alumnos activos del CRM (solo lectura; nunca se toca su archivo): [{ name, rating, lichess }].
  handle('torneos:crm:students', () => ({ ok: true, students: crmStudents.readStudents(path.join(app.getPath('userData'), 'crm', 'crm.json')) }));

  handle('torneos:backup:export', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Exportar copia de Torneos', defaultPath: `chedex-torneos-copia-${today()}.json`, filters: [{ name: 'Copia de Torneos', extensions: ['json'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    store.exportTo(filePath);
    return { ok: true, file: filePath };
  });
  handle('torneos:backup:import', async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      title: 'Importar copia de Torneos', properties: ['openFile'], filters: [{ name: 'Copia de Torneos', extensions: ['json'] }],
    });
    if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
    store.importFrom(filePaths[0]);
    return changed(state());
  });
  handle('torneos:backup:list', () => ({ ok: true, backups: store.list() }));
  handle('torneos:backup:delete', (name) => { store.removeBackup(name); return { ok: true }; });
  handle('torneos:backup:restore', (name) => { store.restore(name); return changed(state()); });

  handle('torneos:pdf', async (o) => {
    const doc = docs.build(store.get(), (t) => L.view(t, E), o); // datos no válidos → error antes del diálogo
    const { canceled, filePath } = await dialog.showSaveDialog(win, { title: doc.title, defaultPath: doc.file, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const pdf = await report.toPdf(doc.html, PARTITION);
    try { await fs.writeFile(filePath, pdf); } catch { throw new Error('No se pudo guardar el PDF en esa ubicación. Elige otra.'); }
    if (o && o.open === true) shell.openPath(filePath);
    return { ok: true, file: filePath };
  });
  handle('torneos:csv', async (o) => {
    const t = store.get().tournaments.find((x) => x.id === (o && o.id));
    if (!t) throw new Error('Ese torneo ya no existe.');
    const v = L.view(t, E);
    if (v.error) throw new Error(v.error);
    if (!v.standings.length) throw new Error('Todavía no hay clasificación que exportar.');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Exportar clasificación', defaultPath: `chedex-${docs.slug(t.name)}-clasificacion.csv`, filters: [{ name: 'CSV', extensions: ['csv'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    try { await fs.writeFile(filePath, docs.standingsCsv(t, v), 'utf8'); } catch { throw new Error('No se pudo guardar el archivo en esa ubicación. Elige otra.'); }
    return { ok: true, file: filePath };
  });

  handle('torneos:projection:open', (id) => {
    if (!store.get().tournaments.some((t) => t.id === id)) throw new Error('Ese torneo ya no existe.');
    if (P.id !== id) { P.id = id; P.timer = { running: false, endsAt: 0, left: 0, total: 0 }; }
    openProjection();
    pushProjection();
    return { ok: true, projection: projState() };
  });
  // s = { mode?, theme?, timer?: 'start'|'pause'|'reset', minutes? (1–600, para reset/start desde cero) }
  handle('torneos:projection:set', (s) => {
    const o = s && typeof s === 'object' ? s : {};
    if (o.mode != null) { if (!MODES.includes(o.mode)) throw new Error('Vista de proyección no válida.'); P.mode = o.mode; }
    if (o.theme != null) P.theme = o.theme === 'claro' ? 'claro' : 'oscuro';
    const T = P.timer, now = Date.now();
    const t = P.id && store.get().tournaments.find((x) => x.id === P.id);
    if (o.timer === 'start' && t && t.status === 'terminado') throw new Error('El torneo está terminado: ya no hace falta cuenta atrás.');
    if (o.timer === 'start' && !T.running) {
      if (!T.left) { const m = Number(o.minutes); if (!Number.isInteger(m) || m < 1 || m > 600) throw new Error('Los minutos de la cuenta atrás van de 1 a 600.'); T.total = T.left = m * 60e3; }
      Object.assign(T, { running: true, endsAt: now + T.left });
    } else if (o.timer === 'pause' && T.running) Object.assign(T, { running: false, left: Math.max(0, T.endsAt - now), endsAt: 0 });
    else if (o.timer === 'reset') Object.assign(T, { running: false, endsAt: 0, left: 0, total: 0 });
    pushProjection();
    return { ok: true, projection: projState() };
  });
  handle('torneos:projection:get', () => projPayload(), true);
}

function openProjection() {
  if (proj && !proj.isDestroyed()) { proj.show(); return; }
  proj = new BrowserWindow({
    width: 1280, height: 760, minWidth: 640, minHeight: 400, backgroundColor: '#0a0a0b', title: 'Chedex · Proyección del torneo', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'projection', 'preload.js'), partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  proj.setMenuBarVisibility(false);
  proj.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  proj.webContents.on('will-navigate', (e) => e.preventDefault());
  proj.loadFile(path.join(__dirname, 'projection', 'index.html'));
  proj.on('closed', () => {
    proj = null;
    if (win && !win.isDestroyed()) win.webContents.send('torneos:projection:closed');
  });
}

function open() {
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
  setupIpc();
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    backgroundColor: '#0a0a0b', title: 'Chedex · Torneos', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.on('closed', () => {
    win = null;
    if (proj && !proj.isDestroyed()) proj.close(); // sin el panel la proyección ya no se actualizaría
  });
}

module.exports = { open };
