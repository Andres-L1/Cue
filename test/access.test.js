// Acceso: decide, vincular/revocar, «Actualizar acceso» y carreras (src/access.js).
const assert = require('assert');
const { decide, createAccess } = require('../src/access');
const H = 3600 * 1000, NOW = 1e12;
assert.strictEqual(decide({ token: '' }, NOW).state, 'locked');
assert.strictEqual(decide({ token: 't', result: 'valid' }, NOW).state, 'ok');
assert.deepStrictEqual(decide({ token: 't', result: 'invalid', lastOk: NOW }, NOW), { state: 'locked', reason: 'revoked' });
assert.strictEqual(decide({ token: 't', result: 'error', lastOk: NOW - 71 * H }, NOW).state, 'ok');
assert.deepStrictEqual(decide({ token: 't', result: 'error', lastOk: NOW - 73 * H }, NOW), { state: 'locked', reason: 'offline' });
assert.strictEqual(decide({ token: 't', result: 'error', lastOk: 0 }, NOW).state, 'locked');

// Flujo completo con un servidor falso: vincular, seguir válido, revocar y quedar bloqueado.
(async () => {
  const os = require('os'), fs = require('fs'), path = require('path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cue-')), 'access.json');
  let reply = { ok: true, status: 200, json: async () => ({ valid: true, username: 'Ana' }) };
  const events = [];
  const acc = createAccess({ file, safeStorage: null, send: (s) => events.push(s.state), fetchFn: async () => { if (reply.fail) throw new Error('red'); return reply; } });
  const valid = reply, code = 'a'.repeat(39) + 'WXYZ';
  assert.strictEqual((await acc.link('corto')).ok, false);
  assert.strictEqual((await acc.link(code)).ok, true);
  assert.strictEqual(acc.status().state, 'ok');
  assert.strictEqual(acc.status().codeHint, 'WXYZ', 'solo los últimos 4 caracteres');
  reply = { ok: false, status: 401, json: async () => ({ valid: false }) };
  await acc.init();
  assert.deepStrictEqual([acc.status().state, acc.status().reason], ['locked', 'revoked']);
  assert.strictEqual(acc.status().codeHint, '');
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).token, '', 'el código revocado se borra');
  assert.deepStrictEqual(events, ['ok', 'locked']);
  reply = valid;
  await acc.link(code);
  acc.unlink();
  assert.deepStrictEqual([acc.status().state, acc.status().codeHint], ['locked', '']);
  console.log('access OK');
})().catch((e) => { console.error(e); process.exit(1); });

// «Actualizar acceso»: el rol cambia al momento y, sin red, se mantiene el anterior.
(async () => {
  const os = require('os'), fs = require('fs'), path = require('path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cue-')), 'access.json');
  let reply = { ok: true, json: async () => ({ valid: true, username: 'Ana', role: 'admin' }) };
  const acc = createAccess({ file, safeStorage: null, send: () => {}, fetchFn: async () => { if (reply.fail) throw new Error('red'); return reply; } });
  await acc.link('b'.repeat(36) + 'ABCD');
  assert.strictEqual(acc.status().role, 'admin');
  reply = { ok: true, json: async () => ({ valid: true, username: 'Ana', role: 'profesor' }) };
  assert.strictEqual(await acc.refresh(), 'valid');
  assert.strictEqual(acc.status().role, 'profesor');
  reply = { fail: true };
  assert.strictEqual(await acc.refresh(), 'error');
  assert.strictEqual(acc.status().role, 'profesor', 'sin red se mantiene el rol');
  assert.ok(Date.now() - acc.status().lastCheck < 5000, 'lastCheck se actualiza al recomprobar, aunque falle');
  console.log('refresh OK');
})();

// Carrera: una comprobación lenta del código viejo no debe pisar ni borrar el código vinculado después.
// Revocado: «Actualizar acceso» devuelve 'invalid' (no 'error'). Cambio de nombre: avisa a la ventana.
(async () => {
  const os = require('os'), fs = require('fs'), path = require('path');
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cue-')), 'access.json');
  const oldCode = 'o'.repeat(36) + 'OLD1', newCode = 'n'.repeat(36) + 'NEW2';
  const ok = (username) => ({ ok: true, status: 200, json: async () => ({ username, role: 'profesor' }) });
  const revoked = { ok: false, status: 401, json: async () => ({}) };
  let pending = null;
  const replies = {};
  const events = [];
  const acc = createAccess({ file, safeStorage: null, send: (s) => events.push(s.username), fetchFn: async (_u, o) => {
    const t = JSON.parse(o.body).token;
    if (t === oldCode && pending) return new Promise((res) => { pending.resolve = res; });
    return replies[t];
  } });
  replies[oldCode] = ok('Ana');
  assert.ok((await acc.link(oldCode)).ok);
  pending = {};
  const slow = acc.refresh(); // comprobación del código viejo en vuelo
  replies[newCode] = ok('Bea');
  assert.ok((await acc.link(newCode)).ok);
  pending.resolve(revoked); // llega tarde: el código viejo está revocado
  assert.strictEqual(await slow, 'valid');
  assert.deepStrictEqual([acc.status().state, acc.status().username, acc.status().codeHint], ['ok', 'Bea', 'NEW2']);
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).token, newCode, 'no se borra el código nuevo');
  replies[newCode] = ok('Bea2');
  assert.strictEqual(await acc.refresh(), 'valid');
  assert.strictEqual(events[events.length - 1], 'Bea2', 'el cambio de nombre se envía');
  replies[newCode] = revoked;
  assert.strictEqual(await acc.refresh(), 'invalid');
  assert.deepStrictEqual([acc.status().state, acc.status().reason], ['locked', 'revoked']);
  console.log('access race OK');
})().catch((e) => { console.error(e); process.exit(1); });
