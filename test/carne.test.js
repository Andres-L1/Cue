// Carné: banco de preguntas y lógica pura (Leitner, racha, simulacro).
const assert = require('assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const L = require('../src/tools/carne/renderer/logic.js');

// data.js y questions-extra.js son scripts de navegador (const globales): se evalúan juntos en un contexto aislado.
const dir = path.join(__dirname, '../src/tools/carne/renderer');
const src = ['data.js', 'questions-extra.js', 'extra-a.js', 'extra-b.js', 'extra-c.js', 'extra-d.js', 'extra-e.js', 'extra-f.js', 'senales.js'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
const { TOPICS, LESSONS, QS, SIGNS } = vm.runInContext(src + ';({ TOPICS, LESSONS, QS, SIGNS })', vm.createContext({}));

// ---------- Banco ----------
assert.strictEqual(TOPICS.length, 14);
assert.strictEqual(LESSONS.length, 14);
TOPICS.forEach((t, i) => assert.strictEqual(t.id, i));
LESSONS.forEach((l, i) => { assert.strictEqual(l.t, i); assert.ok(l.cards.length >= 3 && l.cards.every((c) => c.h && c.x), `lección ${i}`); });
assert.ok(QS.length >= 780, `banco: ${QS.length}`);
const seen = new Set();
QS.forEach((q, i) => {
  const at = `pregunta ${i}: ${q.q}`;
  assert.ok(Number.isInteger(q.t) && q.t >= 0 && q.t <= 13, at);
  assert.ok(typeof q.q === 'string' && q.q.trim(), at);
  assert.ok(Array.isArray(q.o) && q.o.length === 3 && q.o.every((o) => typeof o === 'string' && o.trim()), at);
  assert.strictEqual(new Set(q.o.map((o) => o.trim().toLowerCase())).size, 3, 'opciones distintas · ' + at);
  assert.ok(Number.isInteger(q.a) && q.a >= 0 && q.a <= 2, at);
  assert.ok(typeof q.e === 'string' && q.e.trim(), 'explicación · ' + at);
  const k = q.q.trim().toLowerCase();
  assert.ok(!seen.has(k), 'enunciado duplicado · ' + at); seen.add(k);
});
for (let t = 0; t < 14; t++) assert.ok(L.topicIds(QS, t).length >= 20, `tema ${t}: ${L.topicIds(QS, t).length}`);

// SVG bien formados: un solo <svg> raíz y etiquetas equilibradas.
function wellFormed(s) {
  if (!/^<svg[\s>]/.test(s) || !s.endsWith('</svg>')) return false;
  const stack = [];
  for (const m of s.matchAll(/<(\/?)([a-zA-Z][\w:-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue; // autocerrada
    if (!m[1]) stack.push(m[2]);
    else if (stack.pop() !== m[2]) return false;
  }
  return stack.length === 0 && !/<script|on\w+=/i.test(s);
}
const imgs = QS.filter((q) => q.img);
assert.ok(imgs.length >= 30, `imágenes: ${imgs.length}`);
imgs.forEach((q) => assert.ok(wellFormed(q.img), 'SVG mal formado · ' + q.q));

// ---------- Catálogo de señales ----------
assert.ok(SIGNS.length >= 45, `señales: ${SIGNS.length}`);
const CATS = ['peligro', 'prohibicion', 'obligacion', 'indicacion', 'prioridad'];
CATS.forEach((c) => assert.ok(SIGNS.filter((x) => x.c === c).length >= 4, 'categoría ' + c));
assert.strictEqual(new Set(SIGNS.map((x) => x.name)).size, SIGNS.length, 'nombres únicos');
SIGNS.forEach((x) => { assert.ok(CATS.includes(x.c) && x.name && x.m, x.name); assert.ok(wellFormed(x.svg), 'SVG mal formado · ' + x.name); });
assert.ok(!wellFormed('<svg><g></svg>') && !wellFormed('<svg><g></b></svg>'));

// ---------- Selección ----------
const qs = L.pickQuestions(QS, L.topicIds(QS, 3), 10);
assert.strictEqual(qs.length, 10);
assert.strictEqual(new Set(qs.map((q) => q.id)).size, 10, 'sin repetidas');
qs.forEach((q) => { assert.strictEqual(q.t, 3); assert.strictEqual(q.o[q.a], QS[q.id].o[QS[q.id].a], 'la correcta sigue siéndolo tras barajar'); });
assert.strictEqual(L.pickQuestions(QS, [1, 2], 30).length, 2, 'pide más de las que hay');

// ---------- Leitner y estadística ----------
const D = 1000;
let d = L.emptyData();
L.record(d, 5, 0, false, D);
assert.deepStrictEqual(d.box[5], [1, D]);
assert.deepStrictEqual(d.wrong, [5]);
assert.deepStrictEqual(d.st[0], [0, 1]);
assert.deepStrictEqual(L.dueIds(d, QS.length, D), [5]);
L.record(d, 5, 0, true, D); // vencida hoy: sube a caja 2 (+3 días)
assert.deepStrictEqual(d.box[5], [2, D + 3]);
assert.deepStrictEqual(d.wrong, []);
assert.deepStrictEqual(L.dueIds(d, QS.length, D), []);
L.record(d, 5, 0, true, D + 1); // antes de vencer: no adelanta caja
assert.deepStrictEqual(d.box[5], [2, D + 3]);
L.record(d, 5, 0, true, D + 3); L.record(d, 5, 0, true, D + 10); L.record(d, 5, 0, true, D + 24);
assert.deepStrictEqual(d.box[5], [4, D + 38], 'la caja 4 es el tope (14 días)');
L.record(d, 5, 0, false, D + 40);
assert.deepStrictEqual(d.box[5], [1, D + 40], 'un fallo vuelve a la caja 1');
L.record(d, 7, 0, true, D); // acertada sin caja: no entra en Leitner
assert.strictEqual(d.box[7], undefined);
assert.strictEqual(L.pct(d, 0), Math.round(d.st[0][0] / d.st[0][1] * 100));
assert.strictEqual(L.pct(d, 9), null);
d.box[9999] = [1, D];
assert.ok(!L.dueIds(d, QS.length, D + 50).includes(9999), 'ids fuera del banco se ignoran');

// ---------- Racha ----------
d = L.emptyData();
L.record(d, 1, 0, true, D);
assert.deepStrictEqual(d.streak, { d: D, n: 1 });
L.record(d, 2, 0, true, D);
assert.strictEqual(d.streak.n, 1, 'mismo día no suma');
L.record(d, 3, 0, true, D + 1);
assert.strictEqual(d.streak.n, 2);
assert.strictEqual(L.streakNow(d, D + 1), 2);
assert.strictEqual(L.streakNow(d, D + 2), 2, 'ayer cuenta');
assert.strictEqual(L.streakNow(d, D + 3), 0, 'un día sin practicar la rompe');
L.record(d, 4, 0, true, D + 3);
assert.strictEqual(d.streak.n, 1, 'vuelve a empezar');

// ---------- Simulacro ----------
const sim = Array.from({ length: 30 }, (_, i) => ({ a: i % 3 }));
const right = sim.map((q) => q.a), wrong = (n) => right.map((a, i) => (i < n ? (a + 1) % 3 : a));
assert.deepStrictEqual(L.evalSim(sim, right), { score: 30, total: 30, fails: 0, pass: true });
assert.strictEqual(L.evalSim(sim, wrong(3)).pass, true, '3 fallos aprueba');
assert.strictEqual(L.evalSim(sim, wrong(4)).pass, false, '4 fallos suspende');
const blanks = right.map((a, i) => (i < 4 ? null : a));
assert.deepStrictEqual(L.evalSim(sim, blanks), { score: 26, total: 30, fails: 4, pass: false }, 'sin contestar = fallo');
assert.strictEqual(L.evalSim(sim, right, true).pass, false, 'tiempo agotado suspende');

// ---------- Importación ----------
assert.strictEqual(L.norm(null), null);
assert.strictEqual(L.norm({ best: {}, sims: [], wrong: ['x'] }), null);
assert.deepStrictEqual(L.norm({ best: { 0: 9 }, sims: [{ s: 28 }], wrong: [4] }, D).box, { 4: [1, D] }, 'progreso V2');
assert.deepStrictEqual(L.norm(L.emptyData()), L.emptyData());

console.log('carne OK');
