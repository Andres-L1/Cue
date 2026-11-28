// Torneos · motor: suizo holandés FIDE (casos de bbpPairings, referencia por fuerza bruta, validador y simulaciones),
// liga Berger, eliminatorias, clasificación y desempates. Sin Electron ni red.
const assert = require('assert');
const fs = require('fs'), path = require('path');
const E = require('../src/tools/torneos/engine');
const { maxWeightMatching } = require('../src/tools/torneos/engine/matching');
const { parseTrf, parseExpected } = require('./torneos-trf');
const { refPair } = require('./torneos-reference');

const err = (fn, re) => assert.throws(fn, (e) => re.test(e.message), String(re));
const rng = (seed) => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const key = (pairings) => pairings.filter((p) => p.black != null || p.bye === 'pab').map((p) => `${p.white}-${p.black == null ? 0 : p.black}`).sort().join(' ');
const play = (round, R) => { for (const p of round.pairings) if (p.black != null) { const x = R(); p.result = x < 0.4 ? '1-0' : x < 0.65 ? '1/2-1/2' : x < 0.95 ? '0-1' : x < 0.975 ? '+--' : '--+'; } delete round.warnings; return round; };
const mk = (n, rating = (i) => 2000 - i) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (i + 1), name: 'Jugador ' + (i + 1), rating: rating(i), active: true }));

// ---------- 1. Casos de bbpPairings (test/fixtures/bbp, Apache-2.0) ----------
const bbp = (f) => path.join(__dirname, 'fixtures', 'bbp', f);
for (const f of ['dutch_2025_C5', 'dutch_2025_C9', 'issue_7']) {
  const t = parseTrf(fs.readFileSync(bbp(f + '.input'), 'utf8'));
  const exp = parseExpected(fs.readFileSync(bbp(f + '.output.expected'), 'utf8')).map(([w, b]) => `${w}-${b}`).sort().join(' ');
  for (const searchLimit of [undefined, 0]) {
    const r = E.swissPair(t.players, t.rounds, { totalRounds: t.totalRounds, byes: t.nextByes, searchLimit });
    assert.strictEqual(key(r.pairings), exp, `${f} (searchLimit ${searchLimit})`);
  }
}
{ // issue_7: 60 jugadores; se re-emparejan las 14 rondas jugadas (generadas por bbpPairings) desde las anteriores.
  const t = parseTrf(fs.readFileSync(bbp('issue_7.input'), 'utf8'));
  const first = t.rounds[0].pairings.find((p) => p.white === 1 || p.black === 1);
  for (let r = 0; r < t.rounds.length; r++) {
    const byes = {};
    for (const p of t.rounds[r].pairings) if (p.black == null && p.bye !== 'pab') byes[p.white] = p.bye;
    const got = E.swissPair(t.players, t.rounds.slice(0, r), { totalRounds: t.totalRounds, byes, initialColour: first.white === 1 ? 'W' : 'B' });
    assert.strictEqual(key(got.pairings), key(t.rounds[r].pairings), `issue_7 ronda ${r + 1}`);
  }
}

// ---------- 2. Color (C.04.3 art. 1.7 y 5.2) ----------
assert.deepStrictEqual(E.colourPref([]), { pref: null, strength: 0, cd: 0 });
assert.deepStrictEqual(E.colourPref(['W']), { pref: 'B', strength: 2, cd: 1 });
assert.deepStrictEqual(E.colourPref(['W', 'B']), { pref: 'W', strength: 1, cd: 0 });
assert.deepStrictEqual(E.colourPref(['B', 'W', 'W']), { pref: 'B', strength: 3, cd: 1 });
assert.deepStrictEqual(E.colourPref(['W', 'B', 'W', 'W', 'B', 'W']), { pref: 'B', strength: 3, cd: 2 });
{
  const P = (tpn, cols) => ({ tpn, cols, pref: E.colourPref(cols) });
  assert.strictEqual(E.allocate(P(1, []), P(2, []), 'W'), 'W', '5.2.5 TPN impar → color inicial');
  assert.strictEqual(E.allocate(P(2, []), P(3, []), 'W'), 'B', '5.2.5 TPN par → contrario');
  assert.strictEqual(E.allocate(P(1, ['W']), P(2, ['B'])), 'B', '5.2.1 ambas preferencias');
  assert.strictEqual(E.allocate(P(1, ['W', 'B']), P(2, ['B', 'W', 'W'])), 'W', '5.2.2 la absoluta del rival');
  assert.strictEqual(E.allocate(P(1, ['B', 'W']), P(2, ['W', 'W', 'B', 'W'])), 'W', '5.2.3 alternar respecto a la última diferencia');
}

// ---------- 3. Casos límite del suizo ----------
{
  const one = mk(1);
  const r1 = E.swissPair(one, []);
  assert.deepStrictEqual(r1.pairings, [{ board: 1, white: 'p1', black: null, result: null, bye: 'pab' }]);
  err(() => E.swissPair(one, [r1]), /No existe ningún emparejamiento/);
  const two = mk(2);
  const t1 = E.swissPair(two, []);
  assert.strictEqual(key(t1.pairings), 'p1-p2');
  t1.pairings[0].result = '1/2-1/2';
  err(() => E.swissPair(two, [t1]), /No existe ningún emparejamiento/);
  // Ronda sin resultados completos
  const four = mk(4), a = E.swissPair(four, []);
  err(() => E.swissPair(four, [a]), /Faltan resultados en la ronda 1 \(mesas 1, 2\)/);
  // Impar: un PAB, al último; retirado no se empareja; bye solicitado
  const five = mk(5), b = E.swissPair(five, []);
  assert.deepStrictEqual(b.pairings.filter((p) => p.bye).map((p) => [p.white, p.bye]), [['p5', 'pab']]);
  assert.strictEqual(key(b.pairings), 'p1-p3 p4-p2 p5-0');
  play(b, rng(1));
  five[1].active = false;
  const c = E.swissPair(five, [b], { byes: { p3: 'half' } });
  assert.ok(!JSON.stringify(c.pairings).includes('"p2"'), 'retirado fuera');
  assert.deepStrictEqual(c.pairings.find((p) => p.white === 'p3'), { board: 3, white: 'p3', black: null, result: null, bye: 'half' });
  assert.deepStrictEqual(E.validatePairing(five, [b], c.pairings), []);
  // Ratings nulos y acentos: TPN por rating, sin rating al final, luego nombre
  const tp = E.tpnMap([{ id: 'x', name: 'Íñigo', rating: null }, { id: 'y', name: 'Álvaro', rating: null }, { id: 'z', name: 'Zoe', rating: 1500 }]);
  assert.deepStrictEqual([tp.get('z'), tp.get('y'), tp.get('x')], [1, 2, 3]);
  // Empates a todo: 8 jugadores, 7 rondas sin repetir rival
  const eight = mk(8), rounds = [];
  for (let r = 0; r < 7; r++) {
    const rd = E.swissPair(eight, rounds, { totalRounds: 7 });
    assert.deepStrictEqual(E.validatePairing(eight, rounds, rd.pairings, { totalRounds: 7 }), [], `todo tablas, ronda ${r + 1}`);
    rd.pairings.forEach((p) => { p.result = '1/2-1/2'; }); delete rd.warnings; rounds.push(rd);
  }
  assert.ok(E.standings(eight, rounds).every((s) => s.points === 3.5 && s.rank === 1));
  // Métodos no verificados, a dos partidas, puntos 3/1/0
  err(() => E.swissPair(eight, [], { method: 'dubov' }), /no disponible/);
  const tg = E.swissPair(eight, [], { twoGames: true });
  assert.strictEqual(tg.secondLeg.n, 2);
  assert.deepStrictEqual(tg.secondLeg.pairings.map((p) => [p.white, p.black]), tg.pairings.map((p) => [p.black, p.white]));
  err(() => E.swissPair(eight, [], { byes: { nadie: 'half' } }), /desconocido/);
}

// ---------- 4. Validador independiente ----------
{
  const ps = mk(4), r1 = { n: 1, pairings: [{ board: 1, white: 'p1', black: 'p2', result: '1-0' }, { board: 2, white: 'p3', black: 'p4', result: '0-1' }] };
  const codes = (pairings, rounds = [r1]) => E.validatePairing(ps, rounds, pairings).map((x) => x.code).sort();
  assert.deepStrictEqual(codes([{ white: 'p1', black: 'p2' }, { white: 'p3', black: 'p4' }]), ['C1', 'C1']);
  assert.deepStrictEqual(codes([{ white: 'p1', black: 'p3' }]), ['missing', 'missing']);
  assert.deepStrictEqual(codes([{ white: 'p1', black: 'p3' }, { white: 'p1', black: 'p4' }, { white: 'p2', black: null, bye: 'pab' }]), ['duplicate']);
  assert.deepStrictEqual(codes([{ white: 'p1', black: 'p3' }, { white: 'p2', black: null, bye: 'pab' }, { white: 'p4', black: null, bye: 'pab' }]), ['pabCount']);
  const r2 = { n: 2, pairings: [{ board: 1, white: 'p1', black: 'p4', result: '1-0' }, { board: 2, white: 'p3', black: 'p2', result: '1-0' }] };
  // p1, p3 con WW y p2, p4 con BB: ambas mesas violan C3 y el blanco/negro repetido da diferencia 3 y tres seguidos
  assert.deepStrictEqual(codes([{ white: 'p1', black: 'p3' }, { white: 'p2', black: 'p4' }], [r1, r2]), ['C3', 'C3', 'colourDiff', 'colourDiff', 'colourRow', 'colourRow']);
  const pab = { n: 1, pairings: [{ board: 1, white: 'p1', black: 'p2', result: '1-0' }, { board: 2, white: 'p3', black: null, bye: 'pab' }] };
  assert.deepStrictEqual(E.validatePairing(mk(3), [pab], [{ white: 'p1', black: 'p2' }, { white: 'p3', black: null, bye: 'pab' }]).map((x) => x.code).sort(), ['C1', 'C2']);
}

// ---------- 5. Motor contra la referencia por fuerza bruta (≤ 10 jugadores, semillas fijas) ----------
function compareWithReference(seeds, searchLimit) {
  let rounds = 0, impossible = 0;
  for (let s = 1; s <= seeds; s++) {
    const R = rng(s), n = 3 + Math.floor(R() * 8), total = Math.min(n - 1 + (R() < 0.3 ? 1 : 0), 3 + Math.floor(R() * 5));
    const players = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'J' + i, rating: R() < 0.15 ? null : 1200 + Math.floor(R() * 1000), active: true }));
    const done = [];
    for (let r = 1; r <= total; r++) {
      const byes = {};
      if (R() < 0.15) byes[players[Math.floor(R() * n)].id] = R() < 0.5 ? 'half' : 'zero';
      if (R() < 0.05) players[Math.floor(R() * n)].active = false;
      for (const id of Object.keys(byes)) if (!players.find((p) => p.id === id).active) delete byes[id];
      const opts = { totalRounds: total, byes, initialColour: R() < 0.5 ? 'W' : 'B', searchLimit };
      let eng = null;
      try { eng = E.swissPair(players, done, opts); } catch (e) { if (!/No existe/.test(e.message)) throw e; }
      const ref = refPair(players, done, opts);
      rounds++;
      if (!eng || !ref) { assert.ok(!eng && !ref, `semilla ${s} ronda ${r}: uno empareja y el otro no`); impossible++; break; }
      const k2 = ref.pairs.map((p) => p.join('-')).concat(ref.pab == null ? [] : [ref.pab + '-0']).sort().join(' ');
      assert.strictEqual(key(eng.pairings), k2, `semilla ${s} ronda ${r} (colores incluidos)`);
      assert.deepStrictEqual(E.validatePairing(players, done, eng.pairings, opts), [], `validador, semilla ${s} ronda ${r}`);
      done.push(play(eng, R));
    }
  }
  return { rounds, impossible };
}
const cmpA = compareWithReference(250);
const cmpB = compareWithReference(120, 0); // fuerza el método exacto (emparejamiento ponderado)
assert.ok(cmpA.rounds > 900 && cmpB.rounds > 400);

// ---------- 6. Emparejamiento ponderado contra fuerza bruta ----------
for (let s = 1; s <= 400; s++) {
  const R = rng(1000 + s), n = 2 + Math.floor(R() * 7), edges = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (R() < 0.6 && edges.length < 14) edges.push([i, j, 2 * Math.floor(R() * 50)]);
  const mate = maxWeightMatching(n, edges, true);
  let best = [-1, -1];
  const used = new Array(n).fill(false);
  const rec = (k, c, w) => {
    if (k === edges.length) { if (c > best[0] || (c === best[0] && w > best[1])) best = [c, w]; return; }
    rec(k + 1, c, w);
    const [i, j, x] = edges[k];
    if (!used[i] && !used[j]) { used[i] = used[j] = true; rec(k + 1, c + 1, w + x); used[i] = used[j] = false; }
  };
  rec(0, 0, 0);
  const got = edges.filter(([i, j]) => mate[i] === j);
  assert.deepStrictEqual([got.length, got.reduce((a, e) => a + e[2], 0)], best, `ponderado, semilla ${s}`);
}

// ---------- 7. Simulaciones de 6 a 60 jugadores ----------
let slowest = 0;
for (const n of [6, 9, 12, 17, 24, 33, 40, 51, 60]) for (let s = 1; s <= 3; s++) {
  const R = rng(n * 100 + s), total = Math.min(9, n - 1);
  const players = Array.from({ length: n }, (_, i) => ({ id: i + 1, name: 'Jugador ' + i, rating: R() < 0.1 ? null : 1000 + Math.floor(R() * 1500), active: true }));
  const rounds = [], pab = new Map();
  const t0 = Date.now();
  for (let r = 1; r <= total; r++) {
    if (n > 20 && r === 4) players[5].active = false;
    let rd;
    try { rd = E.swissPair(players, rounds, { totalRounds: total }); } catch (e) { assert.ok(n < 10 && /No existe/.test(e.message), e.message); break; }
    assert.deepStrictEqual(rd.warnings, [], `sin búsqueda limitada (n ${n}, ronda ${r})`);
    assert.deepStrictEqual(E.validatePairing(players, rounds, rd.pairings, { totalRounds: total }), [], `n ${n} semilla ${s} ronda ${r}`);
    assert.ok(E.qualityReport(players, rounds, rd.pairings).maxColourDiff <= 2 || r === total);
    for (const p of rd.pairings) if (p.bye === 'pab') pab.set(p.white, (pab.get(p.white) || 0) + 1);
    rounds.push(play(rd, R));
  }
  assert.ok([...pab.values()].every((v) => v === 1), 'un solo PAB por jugador');
  if (n === 60) slowest = Math.max(slowest, Date.now() - t0);
}
assert.ok(slowest < 2000, `60 jugadores × 9 rondas en ${slowest} ms`);

// ---------- 8. Clasificación y desempates (C.07 2026) ----------
{
  const ps = [{ id: 'A', name: 'Ana', rating: 2000 }, { id: 'B', name: 'Berta', rating: 1900 }, { id: 'C', name: 'Carla', rating: 1800 }, { id: 'D', name: 'Diana', rating: 1700 }];
  const rounds = [
    { n: 1, pairings: [{ board: 1, white: 'A', black: 'B', result: '1-0' }, { board: 2, white: 'C', black: 'D', result: '1/2-1/2' }] },
    { n: 2, pairings: [{ board: 1, white: 'A', black: 'C', result: '1/2-1/2' }, { board: 2, white: 'B', black: 'D', result: '0-1' }] },
  ];
  const st = E.standings(ps, rounds, { tiebreaks: ['buchholz', 'sonnebornBerger', 'directEncounter', 'blacks', 'progressive'] });
  assert.deepStrictEqual(st.map((r) => [r.id, r.rank, r.points]), [['D', 1, 1.5], ['A', 2, 1.5], ['C', 3, 1], ['B', 4, 0]]);
  assert.deepStrictEqual(st[0].tiebreaks, { buchholz: 1, sonnebornBerger: 0.5, directEncounter: 0, blacks: 2, progressive: 2 });
  assert.deepStrictEqual(st[1].tiebreaks, { buchholz: 1, sonnebornBerger: 0.5, directEncounter: 0, blacks: 0, progressive: 2.5 });
  // 3/1/0
  assert.deepStrictEqual(E.standings(ps, rounds, { points: { win: 3, draw: 1, loss: 0, bye: 3 } }).map((r) => r.points), [4, 4, 2, 0]);
  // Rondas no jugadas (art. 16): bye de 0 en la última ronda = categoría 5 (tablas para los rivales); PAB = categoría 1.
  const r2 = { n: 2, pairings: [{ board: 1, white: 'A', black: 'D', result: '1/2-1/2' }, { board: 2, white: 'C', black: null, bye: 'pab' }, { board: 3, white: 'B', black: null, bye: 'zero' }] };
  const r1 = { n: 1, pairings: [{ board: 1, white: 'A', black: 'B', result: '1-0' }, { board: 2, white: 'C', black: 'D', result: '0-1' }] };
  const v = Object.fromEntries(E.standings(ps, [r1, r2], { tiebreaks: ['buchholz', 'buchholzCut1'] }).map((r) => [r.id, r.tiebreaks]));
  assert.deepStrictEqual(v, { A: { buchholz: 2, buchholzCut1: 1.5 }, B: { buchholz: 1.5, buchholzCut1: 1.5 }, C: { buchholz: 2.5, buchholzCut1: 1.5 }, D: { buchholz: 2.5, buchholzCut1: 1.5 } });
  // Encuentro directo cuando todos se enfrentaron
  const tri = [{ n: 1, pairings: [{ board: 1, white: 'A', black: 'B', result: '0-1' }, { board: 2, white: 'C', black: 'D', result: '1-0' }] },
    { n: 2, pairings: [{ board: 1, white: 'B', black: 'C', result: '0-1' }, { board: 2, white: 'D', black: 'A', result: '0-1' }] },
    { n: 3, pairings: [{ board: 1, white: 'C', black: 'A', result: '0-1' }, { board: 2, white: 'B', black: 'D', result: '1-0' }] }];
  assert.deepStrictEqual(E.standings(ps, tri, { tiebreaks: ['directEncounter'] }).map((r) => [r.id, r.rank]), [['A', 1], ['B', 1], ['C', 1], ['D', 4]]);
  err(() => E.standings(ps, [{ n: 1, pairings: [{ board: 1, white: 'A', black: 'B', result: null }] }]), /Faltan resultados/);
  assert.strictEqual(E.standings(ps, [{ n: 1, pairings: [{ board: 1, white: 'A', black: 'B', result: null }] }], { ignorePending: true }).length, 4);
  err(() => E.standings(ps, rounds, { tiebreaks: ['koya'] }), /desconocido/);
  // 3/1/0 (bye = 3) con PAB, incomparecencias, bye de ½ en la última ronda y bye de 0 seguido solo de VUR. Valores a mano.
  const ps5 = ps.concat({ id: 'E', name: 'Eva', rating: 1600 });
  const t310 = [
    { n: 1, pairings: [{ board: 1, white: 'A', black: 'B', result: '1-0' }, { board: 2, white: 'C', black: 'D', result: '1/2-1/2' }, { board: 3, white: 'E', black: null, bye: 'pab' }] },
    { n: 2, pairings: [{ board: 1, white: 'A', black: 'C', result: '+--' }, { board: 2, white: 'B', black: 'E', result: '0-1' }, { board: 3, white: 'D', black: null, bye: 'zero' }] },
    { n: 3, pairings: [{ board: 1, white: 'E', black: 'A', result: '1/2-1/2' }, { board: 2, white: 'D', black: 'B', result: '--+' }, { board: 3, white: 'C', black: null, bye: 'half' }] },
  ];
  const tb = ['buchholzCut1', 'sonnebornBerger', 'standardPoints', 'wins', 'buchholz', 'gamesWon'];
  const s310 = E.standings(ps5, t310, { points: { win: 3, draw: 1, loss: 0, bye: 3 }, tiebreaks: tb });
  assert.deepStrictEqual(s310.map((r) => [r.id, r.rank, r.points, tb.map((t) => r.tiebreaks[t])]), [
    ['E', 1, 7, [10, 25, 2.5, 2, 13, 1]],
    ['A', 2, 7, [10, 22, 2.5, 2, 12, 1]],
    ['B', 3, 3, [14, 6, 1, 1, 16, 0]],
    ['C', 4, 2, [4, 4, 1, 0, 6, 0]],
    ['D', 5, 1, [3, 2, 0.5, 0, 4, 0]],
  ]);
  // PAB que vale como tablas: puntos estándar ½ y no cuenta como victoria (art. 7.7 y 7.1).
  const e1 = E.standings(ps5, t310, { points: { win: 3, draw: 1, loss: 0, bye: 1 }, tiebreaks: ['standardPoints', 'wins'] }).find((r) => r.id === 'E');
  assert.deepStrictEqual([e1.points, e1.tiebreaks], [5, { standardPoints: 2, wins: 1 }]);
}

// ---------- 9. Liga (Berger FIDE) ----------
{
  const ids = (k) => ({ id: k, name: 'J' + k, rating: null });
  const six = E.roundRobin([1, 2, 3, 4, 5, 6].map(ids));
  const fide6 = ['1-6 2-5 3-4', '6-4 5-3 1-2', '2-6 3-1 4-5', '6-5 1-4 2-3', '3-6 4-2 5-1'];
  assert.deepStrictEqual(six.map((r) => r.pairings.map((p) => `${p.white}-${p.black}`).join(' ')), fide6);
  const four = E.roundRobin([1, 2, 3, 4].map(ids));
  assert.deepStrictEqual(four.map((r) => r.pairings.map((p) => `${p.white}-${p.black}`).join(' ')), ['1-4 2-3', '4-3 1-2', '2-4 3-1']);
  const odd = E.roundRobin([1, 2, 3, 4, 5].map(ids), { double: true });
  assert.strictEqual(odd.length, 10);
  const meet = new Map();
  for (const r of odd) {
    assert.strictEqual(r.pairings.filter((p) => p.bye).length, 1);
    for (const p of r.pairings) if (p.black != null) { const k = [p.white, p.black].sort().join(); meet.set(k, (meet.get(k) || []).concat(p.white)); }
  }
  assert.ok([...meet.values()].every((w) => w.length === 2 && w[0] !== w[1]), 'doble vuelta: dos veces, colores invertidos');
  err(() => E.roundRobin([ids(1)]), /al menos 2/);
}

// ---------- 10. Eliminatorias ----------
{
  const ps = mk(5);
  let ko = E.knockout(ps);
  assert.strictEqual(ko.size, 8);
  const w1 = ko.matches.filter((m) => m.round === 1);
  assert.deepStrictEqual(w1.map((m) => [m.a, m.b, m.winner]), [['p1', false, 'p1'], ['p4', 'p5', null], ['p2', false, 'p2'], ['p3', false, 'p3']]);
  err(() => E.setWinner(ko, 'W1-2', 'p1'), /uno de los dos/);
  err(() => E.setWinner(ko, 'W2-1', 'p1'), /aún no tiene/);
  ko = E.setWinner(ko, 'W1-2', 'p5');
  ko = E.setWinner(ko, 'W2-1', 'p5');
  ko = E.setWinner(ko, 'W2-2', 'p3');
  ko = E.setWinner(ko, 'W3-1', 'p3');
  assert.strictEqual(ko.champion, 'p3');
  err(() => E.setWinner(ko, 'W1-2', 'p4'), /posteriores/);
  // Doble KO con byes: resultados aleatorios hasta tener campeón; nadie cae antes de su segunda derrota.
  for (const n of [2, 3, 4, 6, 8, 11]) for (let s = 1; s <= 5; s++) {
    const R = rng(n * 10 + s);
    let br = E.doubleKnockout(mk(n));
    for (let guard = 0; !br.champion && guard < 200; guard++) {
      const m = br.matches.find((x) => x.winner === null && typeof x.a === 'string' && typeof x.b === 'string');
      br = E.setWinner(br, m.id, R() < 0.5 ? m.a : m.b);
    }
    assert.ok(br.champion, `doble KO n ${n}`);
    const losses = new Map();
    for (const m of br.matches) if (typeof m.loser === 'string') losses.set(m.loser, (losses.get(m.loser) || 0) + 1);
    assert.ok([...losses].every(([id, l]) => l <= 2 && (id === br.champion || l >= 1)));
    assert.strictEqual([...losses.values()].filter((l) => l === 2).length + (losses.get(br.champion) === 1 ? 1 : 0), n - 1);
  }
}

console.log(`torneos-engine: OK (referencia: ${cmpA.rounds} + ${cmpB.rounds} rondas comparadas, 0 discrepancias; 60×9 en ${slowest} ms)`);
