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
  todayISO: (d) => d.toISOString().slice(0, 10),
  empty: () => ({ version: 1, items: [] }),
  parseBackup: (txt) => { const o = JSON.parse(txt); if (o.version > 1) throw new Error('versión más nueva'); return o; },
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

// Archivo dañado o de una versión más nueva: no se pisa, se aparta como .corrupt-* y se empieza vacío con aviso.
// (Comportamiento actual documentado: la versión más nueva también se aparta como dañada.)
for (const txt of ['{roto', JSON.stringify({ version: 2, items: [1] })]) {
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'demo.json'), txt);
  clock = new Date(Date.UTC(2026, 10, 3, 12));
  const st = open(dir);
  assert.deepStrictEqual(st.get(), L.empty());
  const aside = fs.readdirSync(dir).find((n) => n.startsWith('demo.corrupt-'));
  assert.ok(aside, 'apartado');
  assert.strictEqual(fs.readFileSync(path.join(dir, aside), 'utf8'), txt, 'sin cambios');
  assert.ok(st.warning().startsWith('W:') && st.warning().endsWith(aside));
}

// Cada herramienta conserva su API pública.
{
  const crm = require('../src/tools/crm/store').createStore(tmpDir());
  const tor = require('../src/tools/torneos/store').createStore(tmpDir());
  const base = ['file', 'load', 'get', 'mutate', 'warning', 'exportTo', 'importFrom', 'exportText', 'importText', 'parse', 'restore', 'list'];
  assert.deepStrictEqual(Object.keys(crm), base, 'CRM sin removeBackup');
  assert.deepStrictEqual(Object.keys(tor), [...base, 'removeBackup']);
  assert.ok(crm.file.endsWith('crm.json') && tor.file.endsWith('torneos.json'));
  // Versión más nueva del CRM: se aparta con el aviso del CRM.
  const dir = tmpDir();
  fs.writeFileSync(path.join(dir, 'crm.json'), JSON.stringify({ version: 99 }));
  const st = require('../src/tools/crm/store').createStore(dir);
  st.get();
  assert.match(st.warning(), /^Los datos del CRM no se podían leer \(La copia es de una versión más nueva/);
  assert.ok(fs.readdirSync(dir).some((n) => n.startsWith('crm.corrupt-')));
}

console.log('json-store OK');
