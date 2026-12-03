const { app, dialog } = require('electron');
const { reuse, createWindow, lockPartition, once, owns, guardedHandle } = require('../../shared/tool-window');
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
const PAUSE = 1000; // entre alumnos, para no cargar a Lichess
const FLUSH = 10; // alumnos descargados por cada escritura de seguimiento.json
let win = null;
let store = null;
let busy = false;

const crmFile = () => path.join(app.getPath('userData'), 'crm', 'crm.json');
const people = () => listPeople(readCrmStudents(crmFile()), store.get());
const state = (extra) => ({ ok: true, people: people(), today: S.todayISO(), warning: store.warning(), busy, ...extra });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const setupIpc = once(() => {
  store = createStore(path.join(app.getPath('userData'), 'seguimiento'));
  lockPartition(PARTITION);

  const handle = guardedHandle((sender) => owns(win, sender));

  handle('seguimiento:list', () => state());

  // ids: lista de ids o 'all'. Avisa del progreso con 'seguimiento:progress'. Un error no detiene a los demás.
  handle('seguimiento:refresh', async (ids) => {
    if (busy) throw new Error('Ya se están actualizando los datos.');
    const targets = people().filter((p) => p.lichess && (ids === 'all' || (Array.isArray(ids) && ids.includes(p.id))));
    if (!targets.length) throw new Error('No hay alumnos con usuario de Lichess que actualizar.');
    busy = true;
    const errors = {};
    const send = (o) => { if (win && !win.isDestroyed()) win.webContents.send('seguimiento:progress', { total: targets.length, ...o }); };
    // Se guarda cada FLUSH alumnos y al final (también si algo corta el bucle), no una escritura completa por alumno.
    let pending = {};
    const flush = () => {
      const ids = Object.keys(pending);
      if (!ids.length) return;
      try { store.setCaches(pending); } catch (err) { for (const id of ids) errors[id] = err.message; }
      pending = {};
    };
    try {
      for (let i = 0; i < targets.length; i++) {
        const p = targets[i];
        send({ done: i, id: p.id, name: p.name });
        try {
          const r = await S.fetchLichess(p.lichess);
          pending[p.id] = { username: p.lichess, fetchedAt: new Date().toISOString(), history: r.history, user: { perfs: r.user.perfs } };
        } catch (err) { errors[p.id] = err.message; }
        if (Object.keys(pending).length >= FLUSH) flush();
        if (i < targets.length - 1) await wait(PAUSE);
      }
      send({ done: targets.length });
    } finally { flush(); busy = false; }
    return state({ errors, refreshed: targets.length });
  });

  handle('seguimiento:addManual', (v) => { const m = store.addManual(v || {}); return state({ id: m.id }); });
  handle('seguimiento:setLichess', (v) => { store.setLichess(v && v.id, v && v.lichess); return state(); });
  handle('seguimiento:remove', (id) => { store.remove(id); return state(); });

  // v = { id, perf, target, by }; start = ELO actual de esa modalidad en la caché (o null).
  handle('seguimiento:setGoal', (v) => {
    const o = v || {};
    const person = people().find((p) => p.id === o.id);
    if (!person) throw new Error('Ese alumno ya no existe.');
    const c = person.cache;
    const start = c && S.PERFS.some(([k]) => k === o.perf) ? S.summary(c.history[o.perf], c.user.perfs[o.perf], 0, S.todayISO()).current : null;
    store.setGoal(o.id, { perf: o.perf, target: o.target, by: o.by, start });
    return state();
  });
  handle('seguimiento:clearGoal', (id) => { store.clearGoal(id); return state(); });

  // o = { id, perf, range, note }
  handle('seguimiento:pdf', async (o) => {
    const person = people().find((p) => p.id === (o && o.id));
    if (!person) throw new Error('Ese alumno ya no existe.');
    return savePdf(docs.build(person, { perf: o.perf, range: o.range, note: o.note, today: S.todayISO() })); // sin datos → error antes del diálogo
  });
  // o = { perf, range, note }
  handle('seguimiento:pdfClass', (o) => {
    const v = o || {};
    return savePdf(docs.buildClass(people(), { perf: v.perf, range: v.range, note: v.note, today: S.todayISO() })); // nadie con datos → error
  });

  async function savePdf(doc) {
    const { canceled, filePath } = await dialog.showSaveDialog(win, { title: doc.title, defaultPath: doc.file, filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (canceled || !filePath) return { ok: false, canceled: true };
    const pdf = await report.toPdf(doc.html, PARTITION);
    try { await fs.writeFile(filePath, pdf); } catch { throw new Error('No se pudo guardar el PDF en esa ubicación. Elige otra.'); }
    return { ok: true, file: filePath };
  }
});

function open() {
  if (reuse(win)) return;
  setupIpc();
  try { store.load(); } catch { /* el error lo verá la interfaz */ } // relee el disco: la copia de la nube puede haberlo cambiado
  win = createWindow(__dirname, { width: 1280, height: 860, minWidth: 900, minHeight: 600, title: 'Chedex · Seguimiento', partition: PARTITION });
  win.on('closed', () => { win = null; });
}

// isBusy: la copia de la nube no descarga mientras un refresco puede guardar encima (setCache con datos en memoria).
module.exports = { open, isBusy: () => busy };
