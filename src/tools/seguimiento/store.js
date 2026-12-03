// Seguimiento: almacén local (proceso principal, sin Electron para probarlo con node). <dir>/seguimiento.json, escritura atómica.
// { version: 1, manual: [{ id, name, lichess }], lichess: { 'crm:<id>': usuario }, cache: { <id>: { username, fetchedAt, history, user } },
//   goals: { <id>: { perf, target, by, start, setAt } } } (goals es opcional: archivos anteriores → {})
// Los campos desconocidos de primer nivel se conservan (como la app). Copias: exportText/importText en texto (sin cache),
// con una copia backups/previa-<fecha>.json antes de sustituir (máx. 7, como CRM). Mismo formato que la app.
// Puede contener nombres de menores y no va cifrado (mismo aviso que Torneos). Nunca registra datos en logs.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { validUser, cleanUser, PERFS, todayISO, withGeneral } = require('./lichess');
const { writeAtomic, KEEP } = require('../../shared/json-store'); // escritura atómica; las copias van aquí (sin diarias)

const KNOWN = ['version', 'manual', 'lichess', 'cache', 'goals'];

const empty = () => ({ version: 1, manual: [], lichess: {}, cache: {}, goals: {} });
const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const isObj = (x) => obj(x) === x;
// Caché con la forma que guarda setCache (historial ya pasado por parseRatingHistory y perfs por parseUser).
// Si no la tiene, se descarta: al actualizar se vuelve a pedir a Lichess en vez de romper la interfaz.
const validCache = (c) => isObj(c) && typeof c.username === 'string' && typeof c.fetchedAt === 'string' &&
  isObj(c.history) && Object.values(c.history).every((pts) => Array.isArray(pts) && pts.every((p) => isObj(p) && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isInteger(p.rating))) &&
  isObj(c.user) && isObj(c.user.perfs) && Object.values(c.user.perfs).every((p) => isObj(p) && Number.isInteger(p.rating) && Number.isInteger(p.games));
const validDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const validPerf = (p) => PERFS.some(([k]) => k === p);
const validTarget = (t) => Number.isInteger(t) && t >= 100 && t <= 3500;
const validGoal = (g) => isObj(g) && validPerf(g.perf) && validTarget(g.target) && validDate(g.by) &&
  (g.start === null || Number.isInteger(g.start)) && validDate(g.setAt);

function sanitize(d) {
  const o = obj(d);
  if (o.version !== 1) throw new Error('formato desconocido');
  return {
    version: 1,
    manual: (Array.isArray(o.manual) ? o.manual : []).filter((m) => m && typeof m.id === 'string' && typeof m.name === 'string' && validUser(m.lichess)),
    lichess: Object.fromEntries(Object.entries(obj(o.lichess)).filter(([, v]) => validUser(v))),
    cache: Object.fromEntries(Object.entries(obj(o.cache)).filter(([, c]) => validCache(c))),
    goals: Object.fromEntries(Object.entries(obj(o.goals)).filter(([, g]) => validGoal(g))),
    ...Object.fromEntries(Object.entries(o).filter(([k]) => !KNOWN.includes(k))),
  };
}

// Texto de una copia → datos válidos (sin efectos). Lanza con un motivo claro si no es una copia de Seguimiento.
function parseBackup(text) {
  let raw;
  try { raw = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch { throw new Error('El archivo no es una copia válida (JSON dañado).'); }
  try { return sanitize(raw); } catch { throw new Error('No es una copia de Seguimiento válida (formato desconocido).'); }
}

// Alumnos del CRM (con el usuario puesto aquí si lo hay) + manuales. La caché solo vale si es del usuario actual
// y se da con la modalidad 'general' calculada (en disco no se guarda).
// withGeneral cuesta (decenas de ms por alumno con historial largo) y se pide en cada IPC: se memoiza por entrada de caché,
// que es un objeto nuevo en cada descarga (setCache) o lectura del disco.
const GENERAL = new WeakMap();
const general = (c) => { if (!GENERAL.has(c)) GENERAL.set(c, withGeneral(c)); return GENERAL.get(c); };
function listPeople(crm, data) {
  const cacheFor = (id, u) => { const c = data.cache[id]; return c && u && c.username.toLowerCase() === u.toLowerCase() ? general(c) : null; };
  const goal = (id) => (data.goals && Object.hasOwn(data.goals, id) ? data.goals[id] : null);
  const fromCrm = crm.map((s) => { const id = 'crm:' + s.id; const lichess = data.lichess[id] || s.lichess; return { id, name: s.name, lichess, source: 'crm', cache: cacheFor(id, lichess), goal: goal(id) }; });
  const manual = data.manual.map((m) => ({ ...m, source: 'manual', cache: cacheFor(m.id, m.lichess), goal: goal(m.id) }));
  return [...fromCrm, ...manual];
}

function createStore(dir, { now = () => new Date(), newId = () => crypto.randomUUID() } = {}) {
  const file = path.join(dir, 'seguimiento.json');
  const backups = path.join(dir, 'backups');
  let data = null;
  let warning = '';
  const stamp = () => { const d = now(); return `${todayISO(d)}-${[d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join('')}`; };

  function load() {
    warning = '';
    let txt;
    try { txt = fs.readFileSync(file, 'utf8'); } catch (e) {
      if (e.code === 'ENOENT') return (data = empty());
      throw new Error('No se pudo leer el archivo de Seguimiento. Comprueba los permisos de la carpeta.');
    }
    try { data = sanitize(JSON.parse(txt)); } catch {
      const aside = path.join(dir, `seguimiento.corrupt-${stamp()}.json`);
      try { fs.renameSync(file, aside); } catch { throw new Error('Los datos de Seguimiento no se pueden leer y no se han podido apartar. Cierra otros programas que usen el archivo.'); }
      data = empty();
      warning = `Los datos de Seguimiento no se podían leer y se han apartado sin borrarlos en ${aside}. Los alumnos del CRM siguen apareciendo; actualiza para volver a ver sus gráficas.`;
    }
    return data;
  }
  const get = () => data || load();

  function save(next) {
    fs.mkdirSync(dir, { recursive: true }); // fuera del try, como antes: este fallo no se traduce
    try {
      writeAtomic(file, JSON.stringify(next)); // fsync + renombrar; borra el temporal si falla
    } catch {
      throw new Error('No se pudo guardar Seguimiento. Comprueba el espacio libre y los permisos de la carpeta.');
    }
    data = next; // solo si el disco lo tiene
  }

  // Sustituye todo por una copia: valida, guarda el archivo actual como previa-<fecha>.json (máx. 7) y escribe.
  function importText(text) {
    const next = parseBackup(text);
    get();
    try {
      if (fs.existsSync(file)) {
        fs.mkdirSync(backups, { recursive: true });
        fs.copyFileSync(file, path.join(backups, `previa-${stamp()}.json`));
        const old = fs.readdirSync(backups).filter((n) => /^previa-\d{4}-\d{2}-\d{2}-\d{6}\.json$/.test(n)).sort().reverse().slice(KEEP);
        for (const n of old) try { fs.unlinkSync(path.join(backups, n)); } catch { /* se reintentará */ }
      }
    } catch { throw new Error('No se pudo guardar la copia del estado actual; no se ha cambiado nada.'); }
    save(next);
    warning = '';
    return data;
  }

  const user = (raw, required) => {
    const u = cleanUser(raw);
    if (!u && !required) return '';
    if (!validUser(u)) throw new Error('El usuario de Lichess no es válido (de 2 a 30 letras, números, - o _).');
    return u;
  };

  return {
    file, load, get,
    warning: () => warning,
    // Copia en texto, como CRM: { version: 1, ...datos } sin la caché de Lichess (se vuelve a pedir y es lo que más pesa).
    exportText() {
      const { cache, ...rest } = get();
      return JSON.stringify(rest, null, 1);
    },
    importText,
    parse: parseBackup, // valida sin efectos (copia de la nube)
    addManual({ name, lichess } = {}) {
      const n = String(name == null ? '' : name).trim().slice(0, 80);
      if (!n) throw new Error('Falta el nombre del alumno.');
      const m = { id: 'm:' + newId(), name: n, lichess: user(lichess, true) };
      save({ ...get(), manual: [...get().manual, m] });
      return m;
    },
    // Alumno manual: cambia su usuario. Alumno del CRM: usuario guardado solo aquí ('' vuelve al del CRM).
    setLichess(id, raw) {
      const d = get();
      if (String(id).startsWith('crm:')) {
        const u = user(raw, false);
        const lichess = { ...d.lichess };
        if (u) lichess[id] = u; else delete lichess[id];
        return save({ ...d, lichess });
      }
      if (!d.manual.some((m) => m.id === id)) throw new Error('Ese alumno ya no existe.');
      const u = user(raw, true);
      save({ ...d, manual: d.manual.map((m) => (m.id === id ? { ...m, lichess: u } : m)) });
    },
    remove(id) {
      if (String(id).startsWith('crm:')) throw new Error('Los alumnos del CRM se dan de baja desde el CRM.');
      const d = get();
      const cache = { ...d.cache }; delete cache[id];
      const goals = { ...d.goals }; delete goals[id];
      save({ ...d, manual: d.manual.filter((m) => m.id !== id), cache, goals });
    },
    // Sustituye el objetivo anterior. start lo calcula el proceso principal (ELO actual o null).
    setGoal(id, { perf, target, by, start } = {}) {
      const d = get();
      const sid = String(id);
      if (!(sid.startsWith('crm:') && sid.length > 4) && !d.manual.some((m) => m.id === sid)) throw new Error('Ese alumno ya no existe.');
      if (!validPerf(perf)) throw new Error('Elige una modalidad.');
      const t = Number(target);
      if (!validTarget(t)) throw new Error('El ELO objetivo debe ser un número entero entre 100 y 3500.');
      if (!validDate(by)) throw new Error('La fecha límite no es válida (AAAA-MM-DD).');
      const today = todayISO(now());
      if (by < today) throw new Error('La fecha límite no puede ser anterior a hoy.');
      const g = { perf, target: t, by, start: Number.isInteger(start) ? start : null, setAt: today };
      save({ ...d, goals: { ...d.goals, [sid]: g } });
      return g;
    },
    clearGoal(id) {
      const d = get();
      const goals = { ...d.goals }; delete goals[String(id)];
      save({ ...d, goals });
    },
    setCache(id, entry) { this.setCaches({ [id]: entry }); },
    // Varias cachés en una sola escritura (el refresco las agrupa: el archivo puede pesar decenas de MB).
    setCaches(entries) {
      const d = get();
      save({ ...d, cache: { ...d.cache, ...entries } });
    },
  };
}

module.exports = { createStore, listPeople, parseBackup };
