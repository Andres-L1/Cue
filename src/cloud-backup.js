// Copia cifrada en la nube (proceso principal, sin Electron para probarlo con node).
// Paquete en claro { v: 1, createdAt, device: 'pc', app, tools: { crm, torneos, seguimiento } } con el texto de copia de cada
// herramienta; se cifra con cloud-crypto y se guarda en chedex.app/api/backup con el código del launcher como Bearer.
// La contraseña y el código nunca salen de aquí salvo hacia chedex.app (el código) y no se registran.
const { seal, open } = require('./cloud-crypto');

const API = 'https://chedex.app/api/backup';
const TOOLS = [['crm', 'CRM'], ['torneos', 'Torneos'], ['seguimiento', 'Seguimiento']];
const MAX_SIZE = 10485760;
const MSG = {
  toolsOpen: 'Cierra las herramientas antes de descargar la copia',
  replace: 'Esta contraseña no abre tu copia actual. ¿Sustituirla de todos modos?',
  code: 'El código del launcher no es válido. Vincula el launcher con un código nuevo de chedex.app/launcher; tus datos no se han tocado.',
  noToken: 'Vincula el launcher con tu código de chedex.app/launcher para usar la copia en la nube.',
  network: 'No se ha podido conectar con Chedex. Inténtalo de nuevo.',
  none: 'No hay ninguna copia en la nube.',
};

const fail = (message, code) => Object.assign(new Error(message), { code });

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
    if (r.status === 401) throw fail(MSG.code, 'UNAUTHORIZED');
    if (r.status === 404) return null;
    throw fail((j && j.error) || 'Chedex no ha podido completar la operación. Inténtalo más tarde.', 'HTTP');
  }

  const checkPassword = (p) => {
    if (typeof p !== 'string' || p.length < 10) throw fail('La contraseña de copia debe tener al menos 10 caracteres.', 'SHORT_PASSWORD');
  };

  const collect = () => ({
    v: 1, createdAt: new Date().toISOString(), device: 'pc', app: version,
    tools: Object.fromEntries(TOOLS.map(([k]) => [k, stores[k].exportText()])),
  });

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
    for (const [k] of TOOLS) stores[k].importText(p.tools[k]);
  }

  return {
    collect, apply,
    status: async () => ({ backup: await call('GET') }),
    // repeat solo cuenta la primera vez (sin copia en la nube). force: sustituir aunque la contraseña no abra la copia actual.
    async upload({ password, repeat, force = false } = {}) {
      checkPassword(password);
      const current = await call('GET', '/data');
      if (!current && repeat !== password) throw fail('Las dos contraseñas no coinciden.', 'MISMATCH');
      if (current && !force) {
        try { await open(current.envelope, password); } catch { throw fail(MSG.replace, 'CONFIRM_REPLACE'); }
      }
      const envelope = await seal(JSON.stringify(collect()), password, iter ? { iter } : undefined);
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

module.exports = { createCloudBackup, MSG, API };
