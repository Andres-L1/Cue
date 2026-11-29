// Torneos: almacenamiento local (proceso principal, sin Electron para poder probarlo con node). Mismo patrón que el almacén del CRM.
// <dir>/torneos.json (atómico), <dir>/backups/diaria-AAAA-MM-DD.json (máx. 7) y previa-AAAA-MM-DD-HHMMSS.json (máx. 7).
// Nunca registra datos en logs. Errores en español para la interfaz.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const L = require('./logic');

const KEEP = 7;
const BACKUP_RE = /^(diaria|previa)-\d{4}-\d{2}-\d{2}(-\d{6})?\.json$/;

function createStore(dir, { now = () => new Date(), engine = null } = {}) {
  const file = path.join(dir, 'torneos.json');
  const backups = path.join(dir, 'backups');
  const today = () => L.todayISO(now());
  const stamp = () => { const d = now(); return `${today()}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')}`; };
  const ctx = () => ({ today: today(), newId: () => crypto.randomUUID(), engine });
  let data = null;
  let warning = '';

  function writeAtomic(target, obj) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.tmp`;
    try {
      const fd = fs.openSync(tmp, 'w'); // fsync antes de renombrar: un corte de luz no deja el archivo vacío
      try { fs.writeFileSync(fd, JSON.stringify(obj, null, 1)); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(tmp, target);
    } catch (e) {
      try { fs.unlinkSync(tmp); } catch { /* ya no existe */ }
      throw e;
    }
  }
  function prune(kind) {
    const old = fs.readdirSync(backups).filter((n) => n.startsWith(kind + '-') && BACKUP_RE.test(n)).sort().reverse().slice(KEEP);
    for (const n of old) try { fs.unlinkSync(path.join(backups, n)); } catch { /* se reintentará otro día */ }
  }
  function backupCurrent(name) {
    if (!fs.existsSync(file)) return;
    fs.mkdirSync(backups, { recursive: true });
    fs.copyFileSync(file, path.join(backups, name));
    prune(name.slice(0, name.indexOf('-')));
  }

  // Si el archivo está dañado (o es de una versión más nueva) no se pisa: se aparta y se empieza vacío con aviso.
  function load() {
    warning = '';
    let txt;
    try { txt = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') { data = L.empty(); return data; }
      throw new Error('No se pudo leer el archivo de torneos. Comprueba los permisos de la carpeta.');
    }
    try { data = L.parseBackup(txt, today()); } catch (e) {
      const aside = path.join(dir, `torneos.corrupt-${stamp()}.json`);
      try { fs.renameSync(file, aside); } catch {
        throw new Error('Los datos de torneos no se pueden leer y no se han podido apartar. No se ha cambiado nada; cierra otros programas que usen el archivo.');
      }
      data = L.empty();
      warning = `Los datos de torneos no se podían leer (${e.message}) y se han apartado sin borrarlos en ${aside}. ` +
        'Puedes restablecer una copia de seguridad desde la pestaña Exportar de cualquier torneo o desde el inicio.';
    }
    return data;
  }
  const get = () => data || load();

  function save(next) {
    const auto = `diaria-${today()}.json`;
    try {
      if (!fs.existsSync(path.join(backups, auto))) backupCurrent(auto); // antes de la primera escritura del día
      writeAtomic(file, next);
    } catch {
      throw new Error('No se pudieron guardar los torneos. Comprueba el espacio libre y los permisos de la carpeta.');
    }
    data = next; // solo si el disco lo tiene
  }

  function mutate(m) {
    const r = L.applyMutation(get(), m, ctx());
    save(r.data);
    return r;
  }

  function replaceFrom(src) {
    let txt;
    try { txt = fs.readFileSync(src, 'utf8'); } catch { throw new Error('No se pudo leer la copia elegida.'); }
    const next = L.parseBackup(txt, today());
    get();
    try { backupCurrent(`previa-${stamp()}.json`); } catch { throw new Error('No se pudo guardar la copia del estado actual; no se ha cambiado nada.'); }
    save(next);
    warning = '';
    return data;
  }

  function list() {
    let names = [];
    try { names = fs.readdirSync(backups).filter((n) => BACKUP_RE.test(n)); } catch { /* sin copias todavía */ }
    return names.map((name) => {
      const st = fs.statSync(path.join(backups, name));
      return { name, kind: name.startsWith('diaria') ? 'diaria' : 'previa', date: st.mtime.toISOString(), size: st.size };
    }).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.name < b.name ? 1 : -1));
  }

  return {
    file,
    load, get, mutate,
    warning: () => warning,
    exportTo: (target) => {
      try { writeAtomic(target, get()); } catch { throw new Error('No se pudo guardar la copia en esa ubicación. Elige otra.'); }
    },
    importFrom: replaceFrom,
    restore: (name) => {
      if (!BACKUP_RE.test(String(name)) || !list().some((b) => b.name === name)) throw new Error('Esa copia automática ya no existe.');
      return replaceFrom(path.join(backups, name));
    },
    list,
    removeBackup: (name) => {
      if (!BACKUP_RE.test(String(name)) || !list().some((b) => b.name === name)) throw new Error('Esa copia automática ya no existe.');
      fs.unlinkSync(path.join(backups, name));
    },
  };
}

module.exports = { createStore };
