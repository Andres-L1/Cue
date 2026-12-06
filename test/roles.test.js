// Roles: normalización, persistencia en access.json y filtrado de herramientas.
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const { normRole, createAccess, decide } = require('../src/access');
const tools = require('../src/tools');

assert.strictEqual(normRole('profesor'), 'profesor');
assert.strictEqual(normRole('admin'), 'admin');
for (const r of [undefined, null, '', 'alumno', 'ADMIN', 42]) assert.strictEqual(normRole(r), 'cliente', String(r));
assert.strictEqual(decide({ token: 't', result: 'valid' }, 0).state, 'ok');

const ids = (role) => tools.list(role).map((m) => m.id);
assert.deepStrictEqual(ids('cliente'), ['teleprompter', 'board-video', 'carousel']);
assert.deepStrictEqual(ids('profesor'), ['crm', 'seguimiento', 'ejercicios', 'torneos']);
assert.deepStrictEqual(ids('admin'), ['teleprompter', 'board-video', 'carousel', 'crm', 'seguimiento', 'ejercicios', 'torneos', 'carne']);
assert.deepStrictEqual(ids('alumno'), [], 'rol sin herramientas → lista vacía');
assert.strictEqual(tools.launch('crm', 'cliente'), false, 'el cliente no abre el CRM');
assert.strictEqual(tools.launch('carousel', 'profesor'), false, 'el profesor no abre el Carrusel');
assert.strictEqual(tools.launch('nada', 'admin'), false);
// Sin Electron, open() falla: launch devuelve un error legible en vez de lanzar.
const fail = tools.launch('teleprompter', 'cliente');
assert.ok(fail && /No se ha podido abrir Teleprompter/.test(fail.error), JSON.stringify(fail));
for (const m of tools.list('admin')) assert.ok(Array.isArray(m.roles) && m.roles.length, m.id);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-roles-'));
  const file = path.join(dir, 'access.json');
  const code = 'b'.repeat(40);
  let body = { valid: true, username: 'Ana', role: 'profesor' }, fail = false;
  const fetchFn = async () => { if (fail) throw new Error('red'); return { ok: true, status: 200, json: async () => body }; };
  const sent = [];
  let t = 1e12;
  const acc = createAccess({ file, safeStorage: null, send: (s) => sent.push(s), fetchFn, now: () => t });

  assert.ok((await acc.link(code)).ok);
  assert.strictEqual(acc.status().role, 'profesor');
  assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).role, 'profesor', 'el rol se guarda con lastOk');

  // Solo cambia el rol (sigue 'ok'): también se avisa al launcher.
  body = { valid: true, username: 'Ana', role: 'admin' };
  sent.length = 0;
  await acc.init();
  assert.deepStrictEqual(sent.map((s) => [s.state, s.role]), [['ok', 'admin']]);

  // Servidor antiguo sin rol → cliente.
  body = { valid: true, username: 'Ana' };
  await acc.init();
  assert.strictEqual(acc.status().role, 'cliente');

  // Sin conexión: se usa el rol guardado (otra instancia, como al reiniciar la app).
  body = { valid: true, username: 'Ana', role: 'profesor' };
  await acc.init();
  fail = true; t += 3600 * 1000;
  const off = createAccess({ file, safeStorage: null, send: null, fetchFn, now: () => t });
  await off.init();
  assert.deepStrictEqual([off.status().state, off.status().offline, off.status().role], ['ok', true, 'profesor']);

  // access.json antiguo sin rol → cliente.
  fs.writeFileSync(file, JSON.stringify({ token: code, enc: false, username: 'Ana', lastOk: t }));
  const old = createAccess({ file, safeStorage: null, send: null, fetchFn, now: () => t });
  await old.init();
  assert.deepStrictEqual([old.status().state, old.status().role], ['ok', 'cliente']);

  acc.unlink();
  assert.strictEqual(acc.status().role, 'cliente');
  console.log('roles OK');
})().catch((e) => { console.error(e); process.exit(1); });
