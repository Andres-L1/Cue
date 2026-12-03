// Almacén común (src/shared/json-store.js): escritura atómica, copias diarias/previas, archivo dañado y API de cada herramienta.
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const { writeAtomic, createJsonStore, KEEP } = require('../src/shared/json-store');

const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'chedex-jsonstore-'));

// writeAtomic: crea carpetas, escribe el texto tal cual y no deja temporales; si falla, propaga y limpia.
{
  const dir = tmpDir();
  const f = path.join(dir, 'a', 'b.json');
  writeAtomic(f, '{"x":1}');
  assert.strictEqual(fs.readFileSync(f, 'utf8'), '{"x":1}');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(f)), ['b.json'], 'sin .tmp');
  fs.mkdirSync(path.join(dir, 'esdir.json'));
  assert.throws(() => writeAtomic(path.join(dir, 'esdir.json'), 'x')); // renombrar sobre una carpeta falla
  assert.ok(!fs.readdirSync(dir).some((n) => n.endsWith('.tmp')), 'temporal borrado tras el fallo');
}

// Lógica mínima de ejemplo con el mismo contrato que crm/torneos.
const L = {
  VERSION: 1,
  todayISO: (d) => d.toISOString().slice(0, 10),
  empty: () => ({ version: 1, items: [] }),
  parseBackup: (txt) => { const o = JSON.parse(txt); if (o.version > 1) throw new Error('versión más nueva'); if (!Array.isArray(o.items)) throw new Error('registro no válido'); return o; },
  applyMutation: (data, m, ctx) => ({ data: { ...data, items: [...data.items, { v: m.v, id: ctx.newId(), today: ctx.today, extra: ctx.extra }] } }),
};
const msgs = { read: 'R', stuck: 'S', warning: (why, aside) => `W:${why}:${path.basename(aside)}`, save: 'G' };
let clock = new Date(Date.UTC(2026, 10, 1, 12));
const open = (dir) => createJsonStore(dir, { name: 'demo', logic: L, now: () => clock, ctx: { extra: 7 }, sort: (a, b) => (a.name < b.name ? 1 : -1), msgs });

{
  const dir = tmpDir();
  const st = open(dir);
  assert.deepStrictEqual(st.get(), L.empty(), 'sin archivo → vacío');
  assert.strictEqual(st.file, path.join(dir, 'demo.json'));
  const r = st.mutate({ v: 'a' });
  assert.strictEqual(r.data.items[0].extra, 7, 'contexto con campos extra');
  assert.strictEqual(r.data.items[0].today, '2026-11-01');
  assert.strictEqual(fs.readFileSync(st.file, 'utf8'), JSON.stringify(r.data, null, 1), 'JSON con sangría 1');
  assert.strictEqual(st.list().length, 0, 'primera escritura sin archivo previo: no hay copia');
  st.mutate({ v: 'b' });
  assert.deepStrictEqual(st.list().map((b) => b.name), ['diaria-2026-11-01.json'], 'copia diaria antes de escribir');
  st.mutate({ v: 'c' });
  assert.strictEqual(st.list().length, 1, 'una diaria por día');
  // Copias: se guardan como mucho KEEP de cada tipo.
  for (let i = 2; i <= KEEP + 3; i++) { clock = new Date(Date.UTC(2026, 10, i, 12)); st.mutate({ v: i }); }
  assert.strictEqual(st.list().filter((b) => b.kind === 'diaria').length, KEEP);
  // Exportar / importar (con copia previa) / restaurar / borrar copia.
  const exp = path.join(dir, 'fuera', 'copia.json');
  st.exportTo(exp);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(exp, 'utf8')), st.get());
  const n = st.get().items.length;
  st.mutate({ v: 'z' });
  assert.strictEqual(st.importFrom(exp).items.length, n);
  assert.ok(st.list().some((b) => b.kind === 'previa'), 'importar guarda una previa');
  assert.throws(() => st.restore('previa-x.json'), /ya no existe/);
  assert.throws(() => st.removeBackup('../demo.json'), /ya no existe/);
  const prev = st.list().find((b) => b.kind === 'previa').name;
  st.removeBackup(prev);
  assert.ok(!st.list().some((b) => b.name === prev));
  assert.throws(() => st.importFrom(path.join(dir, 'no-existe.json')), /No se pudo leer la copia elegida/);
}

// Archivo dañado (o con un registro que esta versión no acepta): no se pisa, se aparta como .corrupt-* y se empieza
// vacío con aviso. El aviso sigue tras reiniciar (aunque ya se haya guardado encima) hasta que el usuario lo descarta.
for (const txt of ['{roto', JSON.stringify({ version: 1, items: 'no es lista' })]) {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'demo.json'), txt);
  clock = new Date(Date.UTC(2026, 10, 3, 12));
  let st = open(dir);
  assert.deepStrictEqual(st.get(), L.empty());
  const aside = fs.readdirSync(dir).find((n) => n.startsWith('demo.corrupt-'));
  assert.ok(aside, 'apartado');
  assert.strictEqual(fs.readFileSync(path.join(dir, aside), 'utf8'), txt, 'sin cambios');
  assert.ok(st.warning().startsWith('W:') && st.warning().endsWith(aside));
  st.mutate({ v: 1 });
  st = open(dir);
  assert.ok(st.warning().endsWith(aside), 'el aviso sigue tras reiniciar');
  assert.strictEqual(st.readOnly(), false);
  st.dismissWarning();
  assert.strictEqual(st.warning(), '');
  assert.strictEqual(open(dir).warning(), '', 'descartado: no vuelve');
  assert.strictEqual(open(dir).get().items.length, 1);
}
// Restablecer una copia también quita el aviso guardado.
{
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'demo.json'), '{roto');
  open(dir).get();
  open(dir).importText(JSON.stringify({ version: 1, items: [] }));
  assert.strictEqual(open(dir).warning(), '');
}
// Versión más nueva: no se aparta ni se pisa; solo lectura con «Actualiza el Launcher» y sin exportar datos vacíos.
{
  const dir = tmpDir();
  const txt = JSON.stringify({ version: 2, items: [1] });
  fs.writeFileSync(path.join(dir, 'demo.json'), txt);
  const st = open(dir);
  assert.deepStrictEqual(st.get(), L.empty());
  assert.strictEqual(st.readOnly(), true);
  assert.match(st.warning(), /Actualiza el Launcher/);
  for (const fn of [() => st.mutate({ v: 1 }), () => st.importText(JSON.stringify({ version: 1, items: [] })), () => st.exportText(), () => st.exportTo(path.join(dir, 'x.json'))])
    assert.throws(fn, /Actualiza el Launcher/);
  st.dismissWarning();
  assert.match(st.warning(), /Actualiza el Launcher/, 'no se puede descartar');
  assert.deepStrictEqual(fs.readdirSync(dir), ['demo.json'], 'ni apartado ni copias');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'demo.json'), 'utf8'), txt, 'sin cambios');
}

// Cada herramienta conserva su API pública.
{
  const crm = require('../src/tools/crm/store').createStore(tmpDir());
  const tor = require('../src/tools/torneos/store').createStore(tmpDir());
  const base = ['file', 'load', 'get', 'mutate', 'warning', 'readOnly', 'dismissWarning', 'exportTo', 'importFrom', 'exportText', 'importText', 'parse', 'restore', 'list'];
  assert.deepStrictEqual(Object.keys(crm), base, 'CRM sin removeBackup');
  assert.deepStrictEqual(Object.keys(tor), [...base, 'removeBackup']);
  assert.ok(crm.file.endsWith('crm.json') && tor.file.endsWith('torneos.json'));
  // Versión más nueva del CRM y de Torneos: solo lectura, sin apartar.
  for (const [tool, f] of [['crm', 'crm.json'], ['torneos', 'torneos.json']]) {
    const dir = tmpDir();
    fs.writeFileSync(path.join(dir, f), JSON.stringify({ version: 99 }));
    const st = require(`../src/tools/${tool}/store`).createStore(dir);
    assert.strictEqual(st.readOnly(), true);
    assert.match(st.warning(), /Actualiza el Launcher/);
    assert.deepStrictEqual(fs.readdirSync(dir), [f]);
  }
  // Un registro que esta versión no acepta (nota de más de 5000 caracteres) sí aparta el archivo, con aviso persistente.
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'crm.json'), JSON.stringify({ version: 1, students: [{ id: 's1', name: 'A', notes: [{ date: '2026-11-01', text: 'x'.repeat(6000) }] }] }));
  require('../src/tools/crm/store').createStore(dir).get();
  assert.ok(fs.readdirSync(dir).some((n) => n.startsWith('crm.corrupt-')));
  assert.match(require('../src/tools/crm/store').createStore(dir).warning(), /^Los datos del CRM no se podían leer/);
}

console.log('json-store OK');
