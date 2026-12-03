// Almacén JSON local común a CRM y Torneos (proceso principal, sin Electron para poder probarlo con node).
// <dir>/<name>.json (atómico), <dir>/backups/diaria-AAAA-MM-DD.json (máx. 7) y previa-AAAA-MM-DD-HHMMSS.json (máx. 7).
// Cada herramienta pone su lógica (empty, parseBackup con VERSION/normalize, applyMutation, todayISO) y sus mensajes.
// Nunca registra datos en logs. Errores en español para la interfaz.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEEP = 7;
const BACKUP_RE = /^(diaria|previa)-\d{4}-\d{2}-\d{2}(-\d{6})?\.json$/;

// Escribe `text` en un temporal, lo fuerza a disco y lo renombra: un corte de luz no deja el archivo vacío.
function writeAtomic(target, text) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    fs.renameSync(tmp, target);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch { /* ya no existe */ }
    throw e;
  }
}

// opts: name ('crm'), logic (L, con VERSION), now, ctx (campos extra del contexto de mutación), sort (orden de list()),
// msgs: { read, stuck, warning: (motivo, ruta) => texto, save, newer? }.
const NEWER = 'Estos datos son de una versión más nueva del Launcher y aquí solo se pueden ver vacíos. Actualiza el Launcher para recuperarlos; no se ha cambiado nada.';
function createJsonStore(dir, { name, logic: L, now = () => new Date(), ctx: extra = {}, sort, msgs }) {
  const file = path.join(dir, `${name}.json`);
  const backups = path.join(dir, 'backups');
  const warnFile = path.join(dir, `${name}.warning`); // el aviso de archivo apartado sigue tras reiniciar hasta descartarlo
  const newer = msgs.newer || NEWER;
  const today = () => L.todayISO(now());
  const stamp = () => { const d = now(); return `${today()}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')}`; };
  const ctx = () => ({ today: today(), newId: () => crypto.randomUUID(), ...extra });
  const writeJson = (target, obj) => writeAtomic(target, JSON.stringify(obj, null, 1));
  let data = null;
  let warning = '';
  let readOnly = false; // archivo de una versión más nueva: no se aparta ni se pisa
  const forget = () => { warning = ''; try { fs.rmSync(warnFile, { force: true }); } catch { /* se reintentará */ } };

  function prune(kind) {
    const old = fs.readdirSync(backups).filter((n) => n.startsWith(kind + '-') && BACKUP_RE.test(n)).sort().reverse().slice(KEEP);
    for (const n of old) try { fs.unlinkSync(path.join(backups, n)); } catch { /* se reintentará otro día */ }
  }
  function backupCurrent(bname) {
    if (!fs.existsSync(file)) return;
    fs.mkdirSync(backups, { recursive: true });
    fs.copyFileSync(file, path.join(backups, bname));
    prune(bname.slice(0, bname.indexOf('-')));
  }

  // Si el archivo está dañado no se pisa: se aparta y se empieza vacío con aviso (guardado en <name>.warning).
  // Si es de una versión más nueva, ni se aparta: modo solo lectura (vacío) hasta actualizar el Launcher.
  function load() {
    readOnly = false;
    try { warning = fs.readFileSync(warnFile, 'utf8'); } catch { warning = ''; }
    let txt;
    try { txt = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { data = L.empty(); return data; }
      throw new Error(msgs.read);
    }
    let ver;
    try { ver = JSON.parse(txt.replace(/^\uFEFF/, '')).version; } catch { /* dañado: lo decide parseBackup */ }
    if (typeof ver === 'number' && typeof L.VERSION === 'number' && ver > L.VERSION) {
      readOnly = true; warning = newer; data = L.empty();
      return data;
    }
    try { data = L.parseBackup(txt, today()); } catch (e) {
      const aside = path.join(dir, `${name}.corrupt-${stamp()}.json`);
      try { fs.renameSync(file, aside); } catch {
        throw new Error(msgs.stuck);
      }
      data = L.empty();
      warning = msgs.warning(e.message, aside);
      try { writeAtomic(warnFile, warning); } catch { /* el aviso se ve igual en esta sesión */ }
    }
    return data;
  }
  const writable = () => { get(); if (readOnly) throw new Error(newer); };
  const get = () => data || load();

  function save(next) {
    writable();
    const auto = `diaria-${today()}.json`;
    try {
      if (!fs.existsSync(path.join(backups, auto))) backupCurrent(auto); // antes de la primera escritura del día
      writeJson(file, next);
    } catch {
      throw new Error(msgs.save);
    }
    data = next; // solo si el disco lo tiene
  }

  // more: campos del contexto solo para esta mutación (p. ej. Torneos pasa el suizo ya calculado en otro hilo).
  function mutate(m, more) {
    const r = L.applyMutation(get(), m, { ...ctx(), ...more });
    save(r.data);
    return r;
  }

  // Sustituye todo por el contenido de una copia, guardando antes una copia «previa» del estado actual.
  function replaceFrom(src) {
    let txt;
    try { txt = fs.readFileSync(src, 'utf8'); } catch { throw new Error('No se pudo leer la copia elegida.'); }
    return replaceText(txt);
  }
  function replaceText(txt) {
    const next = L.parseBackup(txt, today()); // lanza con el motivo si no es válida
    writable();
    try {
      backupCurrent(`previa-${stamp()}.json`);
    } catch { throw new Error('No se pudo guardar la copia del estado actual; no se ha cambiado nada.'); }
    save(next);
    forget();
    return data;
  }

  function list() {
    let names = [];
    try { names = fs.readdirSync(backups).filter((n) => BACKUP_RE.test(n)); } catch { /* sin copias todavía */ }
    return names.map((bname) => {
      const st = fs.statSync(path.join(backups, bname));
      return { name: bname, kind: bname.startsWith('diaria') ? 'diaria' : 'previa', date: st.mtime.toISOString(), size: st.size };
    }).sort(sort);
  }
  const existing = (bname) => {
    if (!BACKUP_RE.test(String(bname)) || !list().some((b) => b.name === bname)) throw new Error('Esa copia automática ya no existe.');
    return path.join(backups, bname);
  };

  return {
    file,
    load, get, mutate,
    warning: () => { get(); return warning; },
    readOnly: () => { get(); return readOnly; },
    // El usuario descarta el aviso de archivo apartado (el de versión más nueva no se puede descartar).
    dismissWarning: () => { get(); if (!readOnly) forget(); },
    exportTo: (target) => {
      writable(); // no exportar como copia unos datos vacíos que no son los del usuario
      try { writeJson(target, get()); } catch { throw new Error('No se pudo guardar la copia en esa ubicación. Elige otra.'); }
    },
    importFrom: replaceFrom,
    // Copia en texto (la de la nube): mismo contenido que exportTo/importFrom, sin archivo.
    exportText: () => { writable(); return JSON.stringify(get(), null, 1); },
    importText: replaceText,
    parse: (txt) => L.parseBackup(txt, today()), // valida sin efectos; lanza con el motivo
    restore: (bname) => replaceFrom(existing(bname)),
    list,
    removeBackup: (bname) => fs.unlinkSync(existing(bname)),
  };
}

module.exports = { writeAtomic, createJsonStore, BACKUP_RE, KEEP };
