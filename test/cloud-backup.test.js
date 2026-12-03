// Copia en la nube: cifrado (fixture común con la app), exportText/importText de CRM y Torneos, collect/apply todo o nada,
// y el cliente HTTP con fetch falso (401, contraseña equivocada, sustituir con otra contraseña, herramienta abierta).
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const { seal, open } = require('../src/cloud-crypto');
const { createCloudBackup, createBackupCode, createPairing, MSG } = require('../src/cloud-backup');
const crmStore = require('../src/tools/crm/store');
const torneosStore = require('../src/tools/torneos/store');
const segStore = require('../src/tools/seguimiento/store');

const ITER = 1000; // rápido en pruebas; el fixture usa 600000
const PASS = 'contraseña-larga-1', OTHER = 'otra-contraseña-2';
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'cue-cloud-'));
const stores = (dir) => ({
  crm: crmStore.createStore(path.join(dir, 'crm')),
  torneos: torneosStore.createStore(path.join(dir, 'torneos')),
  seguimiento: segStore.createStore(path.join(dir, 'seguimiento')),
});
const files = (dir) => ['crm/crm.json', 'torneos/torneos.json', 'seguimiento/seguimiento.json']
  .map((f) => { try { return fs.readFileSync(path.join(dir, f), 'utf8'); } catch { return null; } });

// Datos de ejemplo en las tres herramientas.
function seed(s) {
  s.crm.mutate({ kind: 'students', op: 'upsert', item: { name: 'Ana' } });
  s.torneos.mutate({ op: 'create', item: { name: 'Open de prueba', format: 'suizo' } });
  s.seguimiento.addManual({ name: 'Luis', lichess: 'luis99' });
}

// Servidor falso con el contrato de /api/backup.
function fakeServer() {
  const srv = { backup: null, calls: [], status: null };
  srv.fetch = async (url, o = {}) => {
    srv.calls.push({ url, method: o.method, auth: o.headers && o.headers.Authorization });
    const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
    if (srv.status) return res(srv.status, { error: 'El código de copia no es válido.' });
    const p = new URL(url).pathname;
    if (o.method === 'GET' && p === '/api/backup') return srv.backup ? res(200, { createdAt: srv.backup.createdAt, size: 1, device: srv.backup.device, app: srv.backup.app }) : res(404, { error: 'No hay' });
    if (o.method === 'GET' && p === '/api/backup/data') return srv.backup ? res(200, srv.backup) : res(404, { error: 'No hay' });
    if (o.method === 'PUT' && p === '/api/backup') { const b = JSON.parse(o.body); srv.backup = { ...b, createdAt: 1700000000000 }; return res(200, { createdAt: 1700000000000, size: b.envelope.length }); }
    if (o.method === 'DELETE' && p === '/api/backup') { srv.backup = null; return res(200, { ok: true }); }
    return res(404, {});
  };
  return srv;
}
const COPY_CODE = 'C'.repeat(39) + 'WXYZ'; // código de copia de chedex.app/copia (no el del launcher)
const client = (s, srv, extra = {}) => createCloudBackup({ token: () => COPY_CODE, stores: s, version: '1.7.1', fetchFn: srv.fetch, iter: ITER, ...extra });

(async () => {
  // ---- cifrado: el fixture de la app se abre aquí ----
  const fx = fs.readFileSync(path.join(__dirname, 'fixtures', 'cloud-envelope.json'), 'utf8').trim();
  assert.strictEqual(await open(fx, 'contraseña-de-prueba-1'), '{"hola":"mundo ñ"}', 'fixture común');
  await assert.rejects(open(fx, 'otra'), (e) => e.code === 'WRONG_PASSWORD');
  assert.strictEqual(await open(await seal('x ñ', PASS, { iter: ITER }), PASS), 'x ñ');
  await assert.rejects(open('{"v":1}', PASS), (e) => e.code === 'BAD_ENVELOPE');

  // ---- exportText/importText de CRM y Torneos: ida y vuelta, previa y rechazo sin tocar nada ----
  {
    const a = stores(tmp()), bDir = tmp(), b = stores(bDir);
    seed(a); seed(b); b.crm.mutate({ kind: 'students', op: 'upsert', item: { name: 'Otro' } });
    for (const k of ['crm', 'torneos']) {
      const t = a[k].exportText();
      assert.deepStrictEqual(JSON.parse(t), a[k].get(), `${k}: el texto es la copia completa`);
      assert.deepStrictEqual(a[k].parse(t), a[k].get(), `${k}: parse valida sin efectos`);
      b[k].importText(t);
      assert.deepStrictEqual(b[k].get(), a[k].get(), `${k}: ida y vuelta`);
      assert.ok(b[k].list().some((x) => x.kind === 'previa'), `${k}: deja copia previa`);
      const before = fs.readFileSync(b[k].file, 'utf8');
      assert.throws(() => b[k].importText('{no'), /JSON dañado/);
      assert.throws(() => b[k].parse('{"version":9}'), /más nueva/);
      assert.strictEqual(fs.readFileSync(b[k].file, 'utf8'), before, `${k}: copia inválida no cambia nada`);
    }
  }

  // ---- ida y vuelta completa: collect → seal → subir → descargar → apply deja los datos iguales ----
  {
    const srv = fakeServer();
    const a = stores(tmp()); seed(a);
    const ca = client(a, srv);
    const plain = ca.collect();
    assert.strictEqual(plain.v, 1); assert.strictEqual(plain.device, 'pc'); assert.strictEqual(plain.app, '1.7.1');
    assert.ok(!Number.isNaN(Date.parse(plain.createdAt)));
    assert.deepStrictEqual(Object.keys(plain.tools), ['crm', 'torneos', 'seguimiento']);
    assert.ok(!('cache' in JSON.parse(plain.tools.seguimiento)), 'Seguimiento sin caché');

    assert.deepStrictEqual(await ca.status(), { linked: true, hint: 'WXYZ', backup: null }, 'al renderer solo los 4 últimos');
    await assert.rejects(ca.upload({ password: 'corta', repeat: 'corta' }), /al menos 6 caracteres/);
    await assert.rejects(ca.upload({ password: PASS, repeat: PASS + 'x' }), /no coinciden/, 'la primera vez se pide dos veces');
    await ca.upload({ password: PASS, repeat: PASS });
    assert.strictEqual(srv.calls.at(-1).auth, 'Bearer ' + COPY_CODE, 'Bearer con el código de copia');
    assert.strictEqual(srv.backup.device, 'pc');
    assert.ok(!srv.backup.envelope.includes('Ana'), 'el servidor no ve los datos');
    assert.strictEqual((await ca.status()).backup.device, 'pc');

    const bDir = tmp(), b = stores(bDir);
    b.crm.mutate({ kind: 'students', op: 'upsert', item: { name: 'Se sustituye' } });
    const cb = client(b, srv);
    // contraseña equivocada al descargar: «Contraseña incorrecta» y nada cambia
    const before = files(bDir);
    await assert.rejects(cb.download({ password: OTHER }), (e) => e.code === 'WRONG_PASSWORD' && e.message === 'Contraseña incorrecta');
    assert.deepStrictEqual(files(bDir), before, 'contraseña equivocada no cambia nada');
    // con una herramienta abierta se rechaza sin tocar nada
    const busy = client(b, srv, { toolsOpen: () => true });
    await assert.rejects(busy.download({ password: PASS }), (e) => e.message === 'Cierra las herramientas antes de descargar la copia');
    assert.throws(() => busy.apply(plain), /Cierra las herramientas antes de descargar la copia/);
    assert.deepStrictEqual(files(bDir), before, 'herramienta abierta no cambia nada');

    const r = await cb.download({ password: PASS });
    assert.strictEqual(r.device, 'pc');
    for (const k of ['crm', 'torneos', 'seguimiento']) assert.deepStrictEqual(b[k].get(), a[k].get(), `${k} igual tras descargar`);
    assert.ok(b.crm.list().some((x) => x.kind === 'previa'), 'copia local previa antes de sustituir');

    // subir encima con otra contraseña: pide confirmación y no sube nada hasta confirmarla
    const env = srv.backup.envelope;
    await assert.rejects(cb.upload({ password: OTHER }), (e) => e.code === 'CONFIRM_REPLACE' && e.message === MSG.replace);
    assert.strictEqual(srv.backup.envelope, env, 'sin confirmar no se sustituye');
    assert.strictEqual(MSG.replace, 'Esta contraseña no abre tu copia actual. ¿Sustituirla de todos modos?');
    await cb.upload({ password: OTHER, force: true });
    assert.notStrictEqual(srv.backup.envelope, env);
    // con la misma contraseña también pide confirmación, con la fecha y el dispositivo de la copia actual
    const env2 = srv.backup.envelope;
    await assert.rejects(cb.upload({ password: OTHER }), (e) => e.code === 'CONFIRM_OVERWRITE' && /^Esto sustituirá la copia de la nube del .+ \(PC\)\. ¿Continuar\?$/.test(e.message));
    assert.strictEqual(srv.backup.envelope, env2, 'sin confirmar no se sustituye');
    await cb.upload({ password: OTHER, force: true });
    assert.notStrictEqual(srv.backup.envelope, env2);

    await cb.remove();
    assert.strictEqual(srv.backup, null);
    await assert.rejects(cb.download({ password: OTHER }), /No hay ninguna copia/);
  }

  // ---- apply con una parte inválida (Seguimiento corrupto): no se aplica ninguna ----
  {
    const a = stores(tmp()); seed(a);
    const bDir = tmp(), b = stores(bDir); b.crm.mutate({ kind: 'students', op: 'upsert', item: { name: 'Queda' } });
    const plain = client(a, fakeServer()).collect();
    const before = files(bDir);
    const cb = client(b, fakeServer());
    assert.throws(() => cb.apply({ ...plain, tools: { ...plain.tools, seguimiento: '{"version":7}' } }), /Seguimiento/);
    assert.throws(() => cb.apply({ ...plain, tools: { crm: plain.tools.crm, torneos: plain.tools.torneos } }), /Seguimiento/);
    assert.throws(() => cb.apply({ ...plain, tools: { ...plain.tools, torneos: 'basura' } }), /Torneos/);
    assert.throws(() => cb.apply({ v: 2, tools: plain.tools }), /formato/);
    assert.deepStrictEqual(files(bDir), before, 'ninguna parte aplicada');
    assert.deepStrictEqual(b.crm.get().students.map((s) => s.name), ['Queda']);
  }

  // ---- 401: se muestra el mensaje del servidor (genera otro en /copia), los datos se conservan; sin red: error claro ----
  {
    const srv = fakeServer();
    const dir = tmp(), s = stores(dir); seed(s);
    srv.status = 401;
    const c = client(s, srv);
    const before = files(dir);
    assert.deepStrictEqual(await c.status(), { linked: true, hint: 'WXYZ', backup: null, error: 'El código de copia no es válido.', code: 'UNAUTHORIZED' }, 'status conserva linked/hint con el error');
    for (const p of [c.upload({ password: PASS, repeat: PASS }), c.download({ password: PASS }), c.remove()]) {
      await assert.rejects(p, (e) => e.code === 'UNAUTHORIZED' && e.message === 'El código de copia no es válido.');
    }
    assert.deepStrictEqual(files(dir), before, '401 conserva los datos');
    const off = client(s, { fetch: async () => { throw new Error('red'); } });
    assert.match((await off.status()).error, /No se ha podido conectar/);
    // 401 sin mensaje del servidor: texto propio que remite a chedex.app/copia
    const bare = client(s, { fetch: async () => ({ ok: false, status: 401, json: async () => ({}) }) });
    await assert.rejects(bare.remove(), (e) => e.code === 'UNAUTHORIZED' && e.message === MSG.code && /chedex\.app\/copia/.test(e.message));
    // sin código de copia: status no llama a la red y el resto se rechaza con NO_TOKEN
    srv.calls.length = 0;
    const unlinked = client(s, srv, { token: () => '' });
    assert.deepStrictEqual(await unlinked.status(), { linked: false, hint: '', backup: null });
    assert.strictEqual(srv.calls.length, 0, 'sin código no hay petición');
    await assert.rejects(unlinked.upload({ password: PASS, repeat: PASS }), (e) => e.code === 'NO_TOKEN' && e.message === MSG.noToken);
    await assert.rejects(unlinked.download({ password: PASS }), (e) => e.code === 'NO_TOKEN');
  }

  // ---- collect relee el disco: cambios hechos por la herramienta (otra instancia del store) se suben ----
  {
    const dir = tmp(), cloudStores = stores(dir); seed(cloudStores);
    const c = client(cloudStores, fakeServer());
    c.collect(); // deja los datos en memoria
    const tool = stores(dir); // la ventana de la herramienta tiene su propio store
    tool.crm.mutate({ kind: 'students', op: 'upsert', item: { name: 'Nueva' } });
    tool.seguimiento.addManual({ name: 'Marta', lichess: 'marta_1' });
    const plain = c.collect();
    assert.ok(JSON.parse(plain.tools.crm).students.some((s) => s.name === 'Nueva'), 'CRM al día');
    assert.ok(JSON.parse(plain.tools.seguimiento).manual.some((m) => m.name === 'Marta'), 'Seguimiento al día');
  }

  // ---- un archivo local dañado impide subir (sin apartarlo): no se sube una copia vacía ----
  {
    const srv = fakeServer();
    const dir = tmp(), s = stores(dir); seed(s);
    const bad = path.join(dir, 'torneos', 'torneos.json');
    fs.writeFileSync(bad, '{dañado');
    for (let i = 0; i < 2; i++) { // el segundo intento también se rechaza: la subida no aparta el archivo
      await assert.rejects(client(s, srv).upload({ password: PASS, repeat: PASS }), (e) => e.code === 'LOCAL_DAMAGED' && /Torneos/.test(e.message));
    }
    assert.strictEqual(fs.readFileSync(bad, 'utf8'), '{dañado', 'el archivo sigue en su sitio');
    assert.ok(!fs.readdirSync(path.join(dir, 'torneos')).some((n) => n.includes('corrupt')), 'nada apartado');
    assert.strictEqual(srv.backup, null, 'no se sube nada');
    assert.ok(!srv.calls.some((x) => x.method === 'PUT'));
    // sin archivo (herramienta sin usar) sí se sube, vacía
    const fresh = stores(tmp());
    await client(fresh, srv).upload({ password: PASS, repeat: PASS });
    assert.ok(srv.backup, 'herramientas vacías se suben');
  }

  // ---- apply: si una importación falla a mitad, se restauran las anteriores y se dice ----
  {
    const a = stores(tmp()); seed(a);
    const plain = client(a, fakeServer()).collect();
    const bDir = tmp(), b = stores(bDir); b.crm.mutate({ kind: 'students', op: 'upsert', item: { name: 'Original' } });
    const crmBefore = b.crm.get();
    const broken = { ...b, torneos: { ...b.torneos, importText: () => { throw new Error('disco lleno'); } } };
    assert.throws(() => client(broken, fakeServer()).apply(plain), (e) => e.code === 'APPLY_FAILED' && /Torneos/.test(e.message) && /restaurado.*CRM/.test(e.message));
    assert.deepStrictEqual(b.crm.load(), crmBefore, 'CRM vuelve a sus datos anteriores');
  }

  // ---- un refresco de Seguimiento en curso cuenta como herramienta abierta ----
  {
    const { anyToolOpen } = require('../src/cloud-backup');
    const launcher = { isDestroyed: () => false }, other = { isDestroyed: () => false };
    assert.strictEqual(anyToolOpen([launcher], launcher, [() => false]), false);
    assert.strictEqual(anyToolOpen([launcher, other], launcher, [() => false]), true);
    assert.strictEqual(anyToolOpen([launcher], launcher, [() => true]), true, 'Seguimiento ocupado');
    // Seguimiento expone isBusy (con Electron simulado para poder cargarlo con node)
    const stub = new Proxy({}, { get: (_t, k) => (k === '__esModule' ? false : new Proxy(function () {}, { get: () => () => {} })) });
    require.cache[require.resolve('electron')] = { id: 'electron', filename: 'electron', loaded: true, exports: stub };
    const seg = require('../src/tools/seguimiento');
    assert.strictEqual(typeof seg.isBusy, 'function');
    assert.strictEqual(seg.isBusy(), false);
  }

  // ---- código de copia: vincular/desvincular, formato, cifrado e independiente del código del launcher ----
  {
    const dir = tmp(), file = path.join(dir, 'cloud-code.json');
    const fake = { isEncryptionAvailable: () => true, encryptString: (t) => Buffer.from('enc:' + t), decryptString: (b) => b.toString().slice(4) };
    const c = createBackupCode({ file, safeStorage: fake });
    assert.strictEqual(c.get(), '');
    for (const bad of ['', 'corto', 'C'.repeat(42), 'C'.repeat(44), 'C'.repeat(42) + '=', 'C'.repeat(42) + ' x']) {
      assert.throws(() => c.link(bad), (e) => e.code === 'BAD_CODE', `rechaza ${JSON.stringify(bad)}`);
    }
    assert.ok(!fs.existsSync(file), 'formato inválido no guarda nada');
    c.link('  ' + COPY_CODE + '\n');
    assert.strictEqual(c.get(), COPY_CODE);
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!raw.includes(COPY_CODE) && JSON.parse(raw).enc === true, 'guardado cifrado con safeStorage');
    assert.strictEqual(createBackupCode({ file, safeStorage: fake }).get(), COPY_CODE, 'sobrevive al reinicio');
    // desvincular el launcher (access.json) no toca el código de copia, y viceversa
    const { createAccess } = require('../src/access');
    const accFile = path.join(dir, 'access.json');
    const acc = createAccess({ file: accFile, safeStorage: null, fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ username: 'ana' }) }) });
    assert.strictEqual((await acc.link('L'.repeat(43))).ok, true);
    acc.unlink();
    assert.strictEqual(createBackupCode({ file, safeStorage: fake }).get(), COPY_CODE, 'desvincular el launcher no borra el código de copia');
    await acc.link('L'.repeat(43));
    c.unlink();
    assert.strictEqual(c.get(), '');
    assert.strictEqual(createBackupCode({ file, safeStorage: fake }).get(), '', 'desvinculado tras reiniciar');
    assert.strictEqual(JSON.parse(fs.readFileSync(accFile, 'utf8')).token, 'L'.repeat(43), 'desvincular la copia no toca el launcher');
    // sin safeStorage (o no disponible) se guarda igual que el código del launcher
    const plainFile = path.join(dir, 'plain.json');
    createBackupCode({ file: plainFile, safeStorage: null }).link(COPY_CODE);
    assert.strictEqual(createBackupCode({ file: plainFile, safeStorage: null }).get(), COPY_CODE);
  }

  // ---- emparejamiento: POST /pair, sondeo de /pair/claim, guardado por el mismo camino que un código pegado ----
  {
    const SECRET = 'S'.repeat(43), PAIR = 'P'.repeat(43), TOKEN = 'T'.repeat(39) + 'PAIR';
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    // claims: respuestas sucesivas de /pair/claim ('net' = fallo de red); pairRes: respuesta de /pair
    const pairing = ({ claims = [], pairRes, link, max } = {}) => {
      const t = { calls: [], sent: [], opened: [], linked: [] };
      const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
      t.fetch = async (url, o = {}) => {
        t.calls.push({ url, method: o.method, body: o.body });
        if (url.endsWith('/api/backup/pair')) {
          if (pairRes === 'net') throw new Error('offline');
          return pairRes || res(201, { pair: PAIR, secret: SECRET, check: 'AB2C', url: 'https://chedex.app/copia?pair=' + PAIR, expiresIn: 600 });
        }
        const c = claims.length > 1 ? claims.shift() : claims[0] || res(202, { pending: true });
        if (c === 'net') throw new Error('offline');
        return c;
      };
      t.p = createPairing({
        fetchFn: t.fetch, every: 5, max, send: (s) => t.sent.push(s), open: (u) => t.opened.push(u),
        link: link || (async (tok) => { t.linked.push(tok); return { linked: true, hint: tok.slice(-4), backup: null }; }),
      });
      t.claims = () => t.calls.filter((c) => c.url.endsWith('/pair/claim'));
      t.until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await sleep(5); assert.ok(f(), 'condición no alcanzada'); };
      return t;
    };
    const ok = (status, body) => ({ ok: status < 300, status, json: async () => body });

    // pending → pending → done: guarda el token (cifrado, con createBackupCode real) y avisa done
    {
      const dir = tmp(), file = path.join(dir, 'cloud-code.json');
      const fake = { isEncryptionAvailable: () => true, encryptString: (x) => Buffer.from('enc:' + x), decryptString: (b) => b.toString().slice(4) };
      const code = createBackupCode({ file, safeStorage: fake });
      const t = pairing({ claims: [ok(202, { pending: true }), 'net', ok(202, { pending: true }), ok(200, { token: TOKEN })], link: async (tok) => { code.link(tok); return { linked: true, hint: code.get().slice(-4), backup: null }; } });
      await t.p.start();
      assert.deepStrictEqual(t.sent[0], { state: 'waiting', check: 'AB2C' });
      assert.deepStrictEqual(t.opened, ['https://chedex.app/copia?pair=' + PAIR], 'abre la página de copia en el navegador');
      await t.until(() => t.sent.length === 2);
      assert.deepStrictEqual(t.sent[1], { state: 'done', status: { linked: true, hint: 'PAIR', backup: null } });
      assert.strictEqual(t.claims().length, 4, 'un corte de red no detiene el sondeo');
      assert.deepStrictEqual(JSON.parse(t.claims()[0].body), { pair: PAIR, secret: SECRET });
      assert.strictEqual(code.get(), TOKEN);
      const raw = fs.readFileSync(file, 'utf8');
      assert.ok(!raw.includes(TOKEN) && !raw.includes(SECRET) && JSON.parse(raw).enc === true, 'token cifrado; el secret no se guarda');
      assert.ok(!JSON.stringify(t.sent).includes(SECRET) && !JSON.stringify(t.sent).includes(TOKEN), 'ni secret ni token salen hacia el renderer');
      assert.ok(!fs.readdirSync(dir).some((f) => fs.readFileSync(path.join(dir, f), 'utf8').includes(SECRET)), 'el secret no se persiste');
      await sleep(30);
      assert.strictEqual(t.claims().length, 4, 'tras done no se sigue sondeando');
    }
    // token rechazado al guardar (formato o 401 del servidor): error con el mensaje
    {
      const t = pairing({ claims: [ok(200, { token: 'corto' })], link: async (tok) => createBackupCode({ file: path.join(tmp(), 'c.json'), safeStorage: null }).link(tok) });
      await t.p.start();
      await t.until(() => t.sent.length === 2);
      assert.strictEqual(t.sent[1].state, 'error'); assert.ok(/43 caracteres/.test(t.sent[1].message));
    }
    // 410 → expired; tiempo máximo agotado → expired sin más peticiones
    {
      const t = pairing({ claims: [ok(410, { error: 'Caducado' })] });
      await t.p.start();
      await t.until(() => t.sent.length === 2);
      assert.deepStrictEqual(t.sent[1], { state: 'expired' });
      const t2 = pairing({ max: 20 });
      await t2.p.start();
      await t2.until(() => t2.sent.length === 2);
      assert.deepStrictEqual(t2.sent[1], { state: 'expired' });
      const n = t2.claims().length; await sleep(30);
      assert.strictEqual(t2.claims().length, n, 'caducado: deja de sondear');
    }
    // 429 al crear y al sondear, 404 y red al crear: error con el mensaje del servidor (o el propio)
    {
      const t = pairing({ pairRes: ok(429, { error: 'Demasiadas peticiones. Espera unos minutos.' }) });
      await t.p.start();
      assert.deepStrictEqual(t.sent, [{ state: 'error', message: 'Demasiadas peticiones. Espera unos minutos.' }]);
      assert.strictEqual(t.opened.length + t.claims().length, 0, '429: no abre el navegador ni sondea');
      const t2 = pairing({ claims: [ok(429, { error: 'Demasiadas peticiones.' })] });
      await t2.p.start(); await t2.until(() => t2.sent.length === 2);
      assert.deepStrictEqual(t2.sent[1], { state: 'error', message: 'Demasiadas peticiones.' });
      const t3 = pairing({ claims: [ok(404, {})] });
      await t3.p.start(); await t3.until(() => t3.sent.length === 2);
      assert.strictEqual(t3.sent[1].state, 'error'); assert.ok(t3.sent[1].message);
      const t4 = pairing({ pairRes: 'net' });
      await t4.p.start();
      assert.deepStrictEqual(t4.sent, [{ state: 'error', message: MSG.network }]);
      // respuesta con url ajena: solo se abre la página de copia de Chedex
      const t5 = pairing({ pairRes: ok(201, { pair: PAIR, secret: SECRET, check: 'AB2C', url: 'file:///C:/malo.exe', expiresIn: 600 }) });
      await t5.p.start(); t5.p.cancel();
      assert.deepStrictEqual(t5.opened, ['https://chedex.app/copia?pair=' + PAIR]);
    }
    // cancelar detiene el sondeo y no se avisa nada más; volver a empezar crea otro emparejamiento
    {
      const t = pairing();
      await t.p.start();
      await t.until(() => t.claims().length >= 2);
      t.p.cancel();
      const n = t.claims().length; await sleep(40);
      assert.strictEqual(t.claims().length, n, 'cancelar para el sondeo');
      assert.strictEqual(t.sent.length, 1, 'tras cancelar no hay más avisos');
      await t.p.start();
      assert.strictEqual(t.calls.filter((c) => c.url.endsWith('/api/backup/pair')).length, 2);
      t.p.cancel();
    }
  }

  console.log('cloud-backup: OK');
})().catch((e) => { console.error(e); process.exit(1); });
