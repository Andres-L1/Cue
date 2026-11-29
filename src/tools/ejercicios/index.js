const { app, BrowserWindow, ipcMain, dialog, session, shell } = require('electron');
const fs = require('fs/promises');
const path = require('path');
const L = require('./logic');
const P = require('./pack');
const H = require('./history');
const docs = require('./documents');
const report = require('../../shared/pdf'); // toPdf común
const crmStudents = require('../../shared/crm-students');

// Sesión propia para la ventana y sus PDF: se bloquea toda petición que no sea a archivos locales.
// La red (descarga de la base) va solo por el proceso principal.
const PARTITION = 'ejercicios';
const ICON = path.join(__dirname, '..', '..', '..', 'build', 'icon.png');
const BASE = 'https://github.com/Andres-L1/chedex-puzzles/releases/latest/download/';
const HEADERS = { 'User-Agent': 'chedex.app (Launcher)' };
let win = null;
let dir = null;
let puzzles = null; // base cargada en memoria (se carga al primer uso)
let sheet = null; // última selección de la vista previa: { opts, items } — el PDF es exactamente lo que se vio
const S = { remote: null, remoteError: '', downloading: null }; // downloading: { ctrl, got, total }

function state() {
  const meta = P.readMeta(dir);
  const d = S.downloading;
  return {
    ok: true,
    status: d ? 'downloading' : meta ? 'installed' : 'none',
    meta, remote: S.remote, remoteError: S.remoteError,
    update: Boolean(meta && S.remote && S.remote.date > meta.date),
    progress: d ? { got: d.got, total: d.total } : null,
    used: H.load(dir).length,
    themes: L.THEMES_ES, levels: L.LEVELS, counts: L.COUNTS,
  };
}
const push = () => { if (win && !win.isDestroyed()) win.webContents.send('ejercicios:changed', state()); };

async function get(url, signal) {
  let res;
  try { res = await fetch(url, { headers: HEADERS, signal }); } catch (e) {
    if (S.downloading && S.downloading.ctrl.signal.aborted) throw Object.assign(new Error('Descarga cancelada.'), { code: 'cancelada' });
    throw new Error('No se pudo conectar para descargar la base. Comprueba la conexión e inténtalo de nuevo.');
  }
  if (res.status === 404) throw new Error('La base de problemas todavía no está publicada. Inténtalo más tarde.');
  if (!res.ok) throw new Error(`El servidor de descargas respondió con un error (${res.status}). Inténtalo más tarde.`);
  return res;
}
async function fetchManifest(signal) {
  const res = await get(BASE + 'manifest-v1.json', AbortSignal.any([signal, AbortSignal.timeout(15000)]));
  let json;
  try { json = await res.json(); } catch { throw new Error('El manifiesto de la base de problemas no es válido.'); }
  return L.parseManifest(json);
}

// Comprobación silenciosa al abrir: un fallo de red se ignora; un formato desconocido se avisa.
async function check() {
  try { S.remote = await fetchManifest(new AbortController().signal); S.remoteError = ''; } catch (e) { if (e.code === 'formato') { S.remote = null; S.remoteError = e.message; } }
  push();
}

async function download() {
  if (S.downloading) throw new Error('Ya hay una descarga en curso.');
  const ctrl = new AbortController();
  S.downloading = { ctrl, got: 0, total: 0 };
  push();
  try {
    const manifest = await fetchManifest(ctrl.signal);
    S.remote = manifest; S.remoteError = '';
    S.downloading.total = manifest.bytes;
    const res = await get(BASE + 'puzzles-v1.ndjson.gz', AbortSignal.any([ctrl.signal, AbortSignal.timeout(30 * 60e3)]));
    const chunks = [];
    let last = 0;
    try {
      for await (const chunk of res.body) {
        chunks.push(chunk);
        S.downloading.got += chunk.length;
        if (S.downloading.got > manifest.bytes) throw new Error('La descarga llegó dañada; no se ha instalado. Inténtalo de nuevo.');
        if (Date.now() - last > 150) { last = Date.now(); push(); }
      }
    } catch (e) {
      if (ctrl.signal.aborted) throw Object.assign(new Error('Descarga cancelada.'), { code: 'cancelada' });
      throw e.message.startsWith('La descarga') ? e : new Error('Se cortó la conexión durante la descarga. La base anterior sigue intacta.');
    }
    P.installPack({ dir, manifest, gzBuffer: Buffer.concat(chunks) });
    puzzles = null; sheet = null;
    return { ok: true };
  } finally {
    S.downloading = null;
    push();
  }
}

function options(o) {
  const v = o && typeof o === 'object' ? o : {};
  const known = new Set(L.THEMES_ES.map((t) => t.id));
  const themes = Array.isArray(v.themes) ? v.themes.filter((t) => known.has(t)) : [];
  const minRating = Number(v.minRating), maxRating = Number(v.maxRating), count = Number(v.count);
  if (!Number.isInteger(minRating) || !Number.isInteger(maxRating) || minRating < 0 || maxRating > 4000 || minRating > maxRating) throw new Error('El rango de ELO no es válido: el mínimo debe ser menor que el máximo (0–4000).');
  if (!L.COUNTS.includes(count)) throw new Error('Elige cuántos ejercicios quieres en la ficha.');
  const text = (s, n) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
  return { themes, minRating, maxRating, count, title: text(v.title, 80) || 'Ficha de ejercicios', student: text(v.student, 80), solutions: v.solutions !== false, noRepeat: v.noRepeat !== false };
}

function preview(o) {
  const opts = options(o);
  if (!P.readMeta(dir)) throw new Error('Primero descarga la base de problemas.');
  if (!puzzles) puzzles = P.loadPack(dir);
  if (!puzzles.length) throw new Error('La base de problemas está dañada. Quítala y vuelve a descargarla.');
  const exclude = new Set(opts.noRepeat ? H.load(dir) : []);
  const r = L.selectPuzzles(puzzles, { ...opts, exclude });
  const items = [];
  for (const p of r.picked) { try { items.push({ ...p, ...L.toDiagram(p) }); } catch { /* problema inválido en la base: se omite */ } }
  if (!items.length) throw new Error(r.available === 0 && exclude.size && L.selectPuzzles(puzzles, { ...opts, count: 1 }).picked.length ? 'Ya has usado todos los problemas con estos filtros. Reinicia el historial o elige otros temas o nivel.' : 'No hay problemas con estos filtros. Prueba con más temas o con otro nivel.');
  sheet = { opts, items };
  return {
    ok: true, shortage: opts.count - items.length, available: r.available,
    items: items.map((p, i) => ({ n: i + 1, id: p.id, img: docs.boardDataUrl(p.fen), prompt: docs.prompt(p), rating: p.rating, solution: L.solutionText(p.fen, p.solution) })),
  };
}

let ipcReady = false;
function setupIpc() {
  if (ipcReady) return;
  ipcReady = true;
  dir = path.join(app.getPath('userData'), 'ejercicios');
  const ses = session.fromPartition(PARTITION);
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|devtools):/i.test(d.url) }));
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));

  const handle = (ch, fn) => ipcMain.handle(ch, async (e, ...args) => {
    if (!win || win.isDestroyed() || e.sender !== win.webContents) return { ok: false, error: 'Ventana no autorizada.' };
    try { return await fn(...args); } catch (err) { return { ok: false, error: err.message, code: err.code }; }
  });

  handle('ejercicios:state', () => state());
  handle('ejercicios:download', () => download());
  handle('ejercicios:cancel', () => { if (S.downloading) S.downloading.ctrl.abort(); return { ok: true }; });
  handle('ejercicios:remove', () => {
    if (S.downloading) throw new Error('Espera a que termine la descarga.');
    P.removePack(dir); puzzles = null; sheet = null;
    return state();
  });
  handle('ejercicios:history:clear', () => { H.clear(dir); return state(); });
  // Solo nombres de los alumnos activos del CRM (solo lectura); sin CRM → lista vacía.
  handle('ejercicios:students', () => {
    try { return { ok: true, students: crmStudents.readStudents(path.join(app.getPath('userData'), 'crm', 'crm.json')).map((s) => s.name) }; } catch { return { ok: true, students: [] }; }
  });
  handle('ejercicios:preview', (o) => preview(o));
  handle('ejercicios:pdf', async (o) => {
    if (!sheet) throw new Error('Genera primero la vista previa.');
    const { opts, items } = sheet;
    const date = new Date().toISOString().slice(0, 10);
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Guardar ficha', defaultPath: `chedex-${docs.slug(opts.title)}${opts.student ? '-' + docs.slug(opts.student) : ''}-${date}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const pdf = await report.toPdf(docs.sheetHtml({ ...opts, date, items }), PARTITION);
    try { await fs.writeFile(filePath, pdf); } catch { throw new Error('No se pudo guardar el archivo en esa ubicación. Elige otra.'); }
    H.add(dir, items.map((p) => p.id)); // usados: no se repetirán si se marca «no repetir»
    if (o && o.open === true) shell.openPath(filePath);
    return { ...state(), file: filePath };
  });
}

function open() {
  if (win && !win.isDestroyed()) { win.show(); win.focus(); return; }
  setupIpc();
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    backgroundColor: '#0a0a0b', title: 'Chedex · Ejercicios', icon: ICON, autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.setMenuBarVisibility(false);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.once('did-finish-load', () => { if (!S.downloading) check(); });
  win.on('closed', () => { win = null; puzzles = null; sheet = null; if (S.downloading) S.downloading.ctrl.abort(); });
}

module.exports = { open };
