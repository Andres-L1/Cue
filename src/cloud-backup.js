// Copia cifrada en la nube (proceso principal, sin Electron para probarlo con node).
// Paquete en claro { v: 1, createdAt, device: 'pc', app, tools: { crm, torneos, seguimiento } } con el texto de copia de cada
// herramienta; se cifra con cloud-crypto y se guarda en chedex.app/api/backup con el código de copia (chedex.app/copia) como Bearer.
// El código de copia es independiente del código del launcher. La contraseña y el código nunca salen de aquí salvo hacia
// chedex.app (el código) y no se registran.
const fs = require('fs');
const path = require('path');
const { seal, open } = require('./cloud-crypto');

const API = 'https://chedex.app/api/backup';
const SITE = 'https://chedex.app/copia';
const CODE_RE = /^[A-Za-z0-9_-]{43}$/;
const TOOLS = [['crm', 'CRM'], ['torneos', 'Torneos'], ['seguimiento', 'Seguimiento']];
const MAX_SIZE = 10485760;
const MSG = {
  toolsOpen: 'Cierra las herramientas antes de descargar la copia',
  replace: 'Esta contraseña no abre tu copia actual. ¿Sustituirla de todos modos?',
  code: 'El código de copia no es válido. Genera uno nuevo en chedex.app/copia y vincúlalo; tus datos no se han tocado.',
  noToken: 'Vincula tu código de copia para usar la copia en la nube',
  badCode: 'El código de copia no es válido: debe tener 43 caracteres (letras, números, - y _). Cópialo de chedex.app/copia.',
  network: 'No se ha podido conectar con Chedex. Inténtalo de nuevo.',
  none: 'No hay ninguna copia en la nube.',
};

const fail = (message, code) => Object.assign(new Error(message), { code });
const when = (b) => `${new Date(b.createdAt).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })} (${b.device === 'pc' ? 'PC' : 'móvil'})`;

// Hay alguna ventana de herramienta (distinta del launcher) o una herramienta trabajando en segundo plano (busy).
const anyToolOpen = (windows, launcher, busy = []) => windows.some((w) => w !== launcher && !w.isDestroyed()) || busy.some((f) => f());

// stores: { crm, torneos, seguimiento } con exportText, importText y parse. toolsOpen: () => hay alguna ventana de herramienta.
function createCloudBackup({ token, stores, version, toolsOpen = () => false, fetchFn = fetch, iter }) {
  // 404 → null (no hay copia); 401 → código no válido; el resto, con el mensaje del servidor.
  async function call(method, sub = '', body) {
    const t = token();
    if (!t) throw fail(MSG.noToken, 'NO_TOKEN');
    let r;
    try {
      r = await fetchFn(API + sub, {
        method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60000),
        headers: { Authorization: `Bearer ${t}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      });
    } catch { throw fail(MSG.network, 'NETWORK'); }
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    if (r.status === 401) throw fail((j && j.error) || MSG.code, 'UNAUTHORIZED'); // el servidor dice que generes otro en /copia
    if (r.status === 404) return null;
    throw fail((j && j.error) || 'Chedex no ha podido completar la operación. Inténtalo más tarde.', 'HTTP');
  }

  const checkPassword = (p) => {
    if (typeof p !== 'string' || p.length < 6) throw fail('La contraseña de copia debe tener al menos 6 caracteres.', 'SHORT_PASSWORD');
  };

  // Relee el disco (las herramientas guardan con su propio store). Antes valida cada archivo sin moverlo: si uno está dañado
  // no se sube nada, para no sustituir la copia buena de la nube por una vacía.
  function collect() {
    for (const [k, name] of TOOLS) {
      let txt;
      try { txt = fs.readFileSync(stores[k].file, 'utf8'); } catch (e) {
        if (e.code === 'ENOENT') continue; // herramienta sin usar: se sube vacía
        throw fail(`No se pudieron leer los datos de ${name} de este PC; no se ha subido nada.`, 'LOCAL_READ');
      }
      try { stores[k].parse(txt); } catch { // solo se valida: subir no aparta ni mueve ningún archivo
        throw fail(`Los datos de ${name} de este PC están dañados. Abre ${name} para revisarlos antes de subir; no se ha subido nada.`, 'LOCAL_DAMAGED');
      }
    }
    for (const [k] of TOOLS) stores[k].load();
    return {
      v: 1, createdAt: new Date().toISOString(), device: 'pc', app: version,
      tools: Object.fromEntries(TOOLS.map(([k]) => [k, stores[k].exportText()])),
    };
  }

  // Todo o nada: primero se validan las tres partes sin escribir; si alguna falla, no se aplica ninguna.
  // Cada importText deja su copia local previa antes de sustituir.
  function apply(plain) {
    if (toolsOpen()) throw fail(MSG.toolsOpen, 'TOOLS_OPEN'); // una ventana abierta pisaría los datos al guardar
    let p = plain;
    if (typeof p === 'string') try { p = JSON.parse(p); } catch { p = null; }
    if (!p || p.v !== 1 || !p.tools || typeof p.tools !== 'object') throw fail('La copia no tiene un formato válido; no se ha cambiado nada.', 'BAD_BACKUP');
    for (const [k, name] of TOOLS) {
      try {
        if (typeof p.tools[k] !== 'string') throw new Error('Falta en la copia.');
        stores[k].parse(p.tools[k]);
      } catch (e) { throw fail(`La parte de ${name} de la copia no es válida: ${e.message} No se ha cambiado nada.`, 'BAD_PART'); }
    }
    // Si una importación falla a mitad, se vuelven a importar las anteriores con lo que había (leído del disco justo antes).
    const prev = TOOLS.map(([k]) => { stores[k].load(); return stores[k].exportText(); });
    TOOLS.forEach(([k, name], i) => {
      try { stores[k].importText(p.tools[k]); } catch (e) {
        const done = TOOLS.slice(0, i), lost = [];
        done.forEach(([dk, dname], j) => { try { stores[dk].importText(prev[j]); } catch { lost.push(dname); } });
        const back = done.filter(([, n]) => !lost.includes(n)).map(([, n]) => n);
        throw fail(`No se pudo importar ${name}: ${e.message}` +
          (back.length ? ` Se han restaurado los datos anteriores de ${back.join(' y ')}.` : ' No se ha cambiado nada más.') +
          (lost.length ? ` No se pudieron restaurar ${lost.join(' y ')}: usa su copia previa automática.` : ''), 'APPLY_FAILED');
      }
    });
  }

  return {
    collect, apply,
    // Sin código de copia no se llama a la red; al renderer solo van los 4 últimos caracteres del código.
    // Un fallo (401, sin red) va en error sin perder linked/hint, para que el Perfil siga mostrando el código vinculado.
    async status() {
      const t = token();
      if (!t) return { linked: false, hint: '', backup: null };
      try { return { linked: true, hint: t.slice(-4), backup: await call('GET') }; } catch (e) { return { linked: true, hint: t.slice(-4), backup: null, error: e.message, code: e.code }; }
    },
    // repeat solo cuenta la primera vez (sin copia en la nube). force: sustituir aunque la contraseña no abra la copia actual.
    async upload({ password, repeat, force = false } = {}) {
      checkPassword(password);
      const plain = collect(); // antes de la red: con datos locales dañados no se sigue
      const current = await call('GET', '/data');
      if (!current && repeat !== password) throw fail('Las dos contraseñas no coinciden.', 'MISMATCH');
      if (current && !force) {
        // cualquier fallo al abrir (contraseña o sobre ilegible) se trata igual: sustituir solo con confirmación
        try { await open(current.envelope, password); } catch { throw fail(MSG.replace, 'CONFIRM_REPLACE'); }
        throw fail(`Esto sustituirá la copia de la nube del ${when(current)}. ¿Continuar?`, 'CONFIRM_OVERWRITE');
      }
      const envelope = await seal(JSON.stringify(plain), password, iter ? { iter } : undefined);
      if (Buffer.byteLength(envelope) > MAX_SIZE) throw fail('La copia supera los 10 MB.', 'TOO_LARGE');
      return call('PUT', '', { envelope, device: 'pc', app: version });
    },
    async download({ password } = {}) {
      if (toolsOpen()) throw fail(MSG.toolsOpen, 'TOOLS_OPEN');
      const current = await call('GET', '/data');
      if (!current) throw fail(MSG.none, 'NOT_FOUND');
      apply(await open(current.envelope, String(password || ''))); // contraseña equivocada → WRONG_PASSWORD «Contraseña incorrecta»
      return { createdAt: current.createdAt, device: current.device, app: current.app };
    },
    remove: async () => { await call('DELETE'); return {}; },
  };
}

// Código de copia guardado aparte del del launcher (otro archivo), cifrado con safeStorage como access.js si el sistema lo permite.
function createBackupCode({ file, safeStorage }) {
  let code = '';
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    code = raw.code || '';
    if (raw.enc && code) code = safeStorage.decryptString(Buffer.from(code, 'base64'));
  } catch { code = ''; }
  const persist = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const enc = !!(code && safeStorage && safeStorage.isEncryptionAvailable());
    fs.writeFileSync(file, JSON.stringify({ code: enc ? safeStorage.encryptString(code).toString('base64') : code, enc }));
  };
  return {
    get: () => code, // solo para el proceso principal: nunca se pasa por IPC
    link(value) {
      const v = String(value || '').trim();
      if (!CODE_RE.test(v)) throw fail(MSG.badCode, 'BAD_CODE');
      code = v; persist();
    },
    unlink() { code = ''; persist(); },
  };
}

// Emparejamiento (generar el código de copia desde el Perfil): POST /pair, el usuario confirma en chedex.app/copia con su
// sesión de Lichess y aquí se sondea POST /pair/claim hasta recibir el código. El secret solo vive en este cierre: nunca se
// envía al renderer (send) ni se registra. link(token) guarda el código igual que uno pegado. Estados: waiting {check},
// done {status}, expired, error {message}.
function createPairing({ fetchFn = fetch, open, link, send, every = 3000, max = 600000 }) {
  let run = 0, timer = null; // run: ronda actual; cancelar o volver a empezar invalida la anterior
  const cancel = () => { run++; clearTimeout(timer); timer = null; };
  const post = async (sub, body) => {
    const r = await fetchFn(API + sub, {
      method: 'POST', signal: AbortSignal.timeout(20000),
      ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
    });
    return { status: r.status, j: await r.json().catch(() => ({})) };
  };
  const err = (j, fallback) => ({ state: 'error', message: (j && typeof j.error === 'string' && j.error) || fallback });

  async function start() {
    cancel();
    const id = run, live = () => id === run;
    let res;
    try { res = await post('/pair'); } catch { if (live()) send({ state: 'error', message: MSG.network }); return; }
    if (!live()) return;
    const { pair, secret, check, url, expiresIn } = res.j || {};
    if (res.status !== 201 || !CODE_RE.test(pair || '') || !CODE_RE.test(secret || '') || typeof check !== 'string') {
      return send(err(res.j, 'Chedex no ha podido generar el código. Inténtalo más tarde.'));
    }
    const until = Date.now() + Math.min(max, (Number(expiresIn) || 600) * 1000);
    send({ state: 'waiting', check });
    // solo se abre la página de copia de Chedex (una respuesta rara no puede abrir otra cosa en el sistema)
    open(typeof url === 'string' && url.startsWith(SITE + '?') ? url : `${SITE}?pair=${pair}`);
    const tick = async () => {
      if (!live()) return;
      if (Date.now() >= until) { cancel(); return send({ state: 'expired' }); }
      let r;
      try { r = await post('/pair/claim', { pair, secret }); } catch { r = null; } // corte de red: se sigue sondeando
      if (!live()) return;
      if (!r || r.status === 202) { timer = setTimeout(tick, every); return; }
      cancel();
      if (r.status === 410) return send({ state: 'expired' });
      if (r.status !== 200) return send(err(r.j, r.status === 404 ? 'El emparejamiento ya no existe. Vuelve a intentarlo.' : 'Chedex no ha podido completar la operación. Inténtalo más tarde.'));
      try { send({ state: 'done', status: await link(r.j && r.j.token) }); } catch (e) { send({ state: 'error', message: e.message }); }
    };
    timer = setTimeout(tick, every);
  }
  return { start, cancel };
}

module.exports = { createCloudBackup, createBackupCode, createPairing, anyToolOpen, MSG, API, SITE };
