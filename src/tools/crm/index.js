const { app, dialog, shell, Notification } = require('electron');
const { ICON, reuse, createWindow, lockPartition, once, owns, guardedHandle } = require('../../shared/tool-window');
const fs = require('fs/promises');
const path = require('path');
const L = require('./logic');
const { createStore } = require('./store');
const report = require('./report');
const docs = require('./documents');
const ics = require('./ics');
const { finalFen } = require('../carousel/position');

// Sesión propia en memoria para el CRM y sus informes: se bloquea toda petición que no sea a archivos locales.
const PARTITION = 'crm';
let win = null;
let store = null;

function state(extra) {
  const data = store.get(), today = L.todayISO();
  return { ok: true, data, stats: L.stats(data, today), reminders: L.reminders(data, today), balances: L.balances(data), today, warning: store.warning(), readOnly: store.readOnly(), ...extra };
}

// Los canales IPC son del proceso, no de la ventana: se registran una sola vez.
// Solo responden a la ventana del CRM; los errores llegan como { ok: false, error } (sin datos a los logs).
const setupIpc = once(() => {
  store = createStore(path.join(app.getPath('userData'), 'crm'));
  lockPartition(PARTITION);

  const handle = guardedHandle((sender) => owns(win, sender));
  const today = () => L.todayISO();

  handle('crm:data:get', () => state());
  handle('crm:warning:dismiss', () => { store.dismissWarning(); return state(); });
  handle('crm:data:save', (m) => { const r = store.mutate(m); return state({ id: r.id, created: r.created, skipped: r.skipped, count: r.count }); });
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

  // HTML ya validado → diálogo de guardado → PDF (ventana oculta sin red) → disco.
  async function savePdf(html, title, defaultPath, open) {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { title, defaultPath, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const pdf = await report.toPdf(html, PARTITION);
    try { await fs.writeFile(filePath, pdf); } catch { throw new Error('No se pudo guardar el PDF en esa ubicación. Elige otra.'); }
    if (open === true) shell.openPath(filePath);
    return { ok: true, file: filePath };
  }
  handle('crm:report:pdf', (o) => {
    const data = store.get();
    const opts = report.checkOpts(o, data);
    return savePdf(report.buildHtml(data, opts), 'Guardar informe', report.fileName(data, opts), o && o.open);
  });
  handle('crm:sheet:pdf', (o) => {
    const data = store.get();
    const opts = docs.checkSheetOpts(o, data); // FEN no válida → error antes de abrir el diálogo
    return savePdf(docs.sheetHtml(data, opts), 'Guardar hoja de ejercicios', docs.sheetFileName(opts), o && o.open);
  });
  handle('crm:receipt:pdf', (o) => {
    const data = store.get(), id = o && o.paymentId;
    return savePdf(docs.receiptHtml(data, id), 'Guardar recibo', docs.receiptFileName(data, id), o && o.open);
  });
  handle('crm:ics:export', async (o) => {
    const data = store.get();
    const opts = ics.checkOpts(o, data, today());
    const { text, count } = ics.buildIcs(data, opts);
    if (!count) throw new Error('No hay clases en ese periodo.');
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: 'Exportar agenda a calendario', defaultPath: ics.fileName(today()), filters: [{ name: 'Calendario', extensions: ['ics'] }],
    });
    if (canceled || !filePath) return { ok: false, canceled: true };
    try { await fs.writeFile(filePath, text, 'utf8'); } catch { throw new Error('No se pudo guardar el calendario en esa ubicación. Elige otra.'); }
    return { ok: true, file: filePath, count };
  });
});

// ---------- Avisos del sistema (solo mientras la ventana del CRM está abierta) ----------
// Resumen de las clases de hoy la primera vez que se abre el CRM cada día y un aviso N minutos antes de cada clase
// (settings.notifyMinutes; 0 = ninguno). El texto lleva hora y nombre del alumno, nunca su contacto. Nada va a logs.
let ticker = null;
let summaryDay = '';
const sent = new Set();
function toast(title, body) {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: ICON });
  n.on('click', () => { if (win && !win.isDestroyed()) { win.show(); win.focus(); } });
  n.show();
}
function tick() {
  let data;
  try { data = store.get(); } catch { return; } // el error ya lo ve la interfaz
  if (!data.settings.notifyMinutes) return;
  const now = new Date(), day = L.todayISO(now);
  if (summaryDay !== day) {
    summaryDay = day;
    const s = L.todaySummary(data, now);
    if (s) toast(s.title, s.body);
  }
  for (const n of L.dueNotices(data, now, sent)) { sent.add(n.key); toast(n.title, n.body); }
  if (sent.size > 2000) sent.clear();
}
function startNotices() {
  if (ticker) return;
  tick();
  ticker = setInterval(tick, 30e3);
}
function stopNotices() { clearInterval(ticker); ticker = null; }

function open() {
  if (reuse(win)) return;
  setupIpc();
  try { store.load(); } catch { /* el error lo verá la interfaz */ } // relee el disco: la copia de la nube puede haberlo cambiado

  win = createWindow(__dirname, { width: 1280, height: 860, minWidth: 980, minHeight: 640, title: 'Chedex · CRM', partition: PARTITION });
  win.webContents.once('did-finish-load', startNotices);
  win.on('closed', () => { win = null; stopNotices(); });
}

module.exports = { open };
