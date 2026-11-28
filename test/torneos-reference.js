// Solo para tests: emparejador holandés de REFERENCIA por fuerza bruta (≤ 10 jugadores). No comparte código con swiss.js:
// enumera TODOS los candidatos de cada bracket en el orden de generación literal (C.04.3 arts. 3.6, 3.7 y 4) y elige el de
// vector de criterios mínimo (C4…C21); a igualdad, el primero generado. Completitud y PAB por recursión exhaustiva.
const C = require('../src/tools/torneos/engine/common.js');

function refState(players, rounds, opts) {
  const pts = C.pointsOf(opts);
  const recs = C.recordsOf(players, rounds, opts);
  const tpn = C.tpnMap(players);
  const st = new Map();
  for (const p of players) st.set(p.id, { id: p.id, tpn: tpn.get(p.id), score: 0, cols: [], fl: [], met: new Set(), noPab: false, unplayed: 0 });
  rounds.forEach((r, i) => {
    const before = new Map([...st].map(([id, s]) => [id, s.score]));
    for (const [id, s] of st) {
      const x = recs.get(id)[i];
      let f = null;
      if (x.played) { s.cols.push(x.colour); s.met.add(x.opp); if (before.get(id) > before.get(x.opp)) f = 'D'; else if (before.get(id) < before.get(x.opp)) f = 'U'; }
      else { s.unplayed++; if (x.pts > pts.loss) f = 'D'; if (x.kind === 'pab' || (pts.win > 0 && x.pts >= pts.win)) s.noPab = true; }
      s.fl.push(f);
      s.score += x.pts;
    }
  });
  const n = rounds.length + 1;
  for (const s of st.values()) s.top = !!(opts.totalRounds && n === opts.totalRounds && s.score > pts.win * (n - 1) / 2);
  return { st, n };
}

function prefOf(cols) {
  const L = cols.length;
  if (!L) return { c: null, s: 0, d: 0 };
  const d = cols.reduce((a, c) => a + (c === 'W' ? 1 : -1), 0);
  if (d >= 2) return { c: 'B', s: 3, d };
  if (d <= -2) return { c: 'W', s: 3, d };
  if (L > 1 && cols[L - 1] === cols[L - 2]) return { c: cols[L - 1] === 'W' ? 'B' : 'W', s: 3, d };
  if (d === 1) return { c: 'B', s: 2, d };
  if (d === -1) return { c: 'W', s: 2, d };
  return { c: cols[L - 1] === 'W' ? 'B' : 'W', s: 1, d };
}
const flip = (c) => (c === 'W' ? 'B' : 'W');
// Color del mejor clasificado h frente a l (art. 5.2.1 a 5.2.5).
function colourOf(h, l, initial) {
  const ph = prefOf(h.cols), pl = prefOf(l.cols);
  if (ph.c && pl.c && ph.c !== pl.c) return ph.c;
  if (ph.c && !pl.c) return ph.c;
  if (pl.c && !ph.c) return flip(pl.c);
  if (ph.c) {
    if (ph.s > pl.s) return ph.c;
    if (pl.s > ph.s) return flip(pl.c);
    if (ph.s === 3 && Math.abs(ph.d) > Math.abs(pl.d)) return ph.c;
    if (ph.s === 3 && Math.abs(pl.d) > Math.abs(ph.d)) return flip(pl.c);
  }
  const a = h.cols.slice().reverse(), b = l.cols.slice().reverse();
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return flip(a[i]);
  if (ph.c) return ph.c;
  return h.tpn % 2 ? initial : flip(initial);
}

function cmp(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const x = a[i] === undefined ? 0 : a[i], y = b[i] === undefined ? 0 : b[i];
    if (Array.isArray(x) || Array.isArray(y)) { const c = cmp(Array.isArray(x) ? x : [], Array.isArray(y) ? y : []); if (c) return c; continue; }
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}
function subsets(arr, k) {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [h, ...t] = arr;
  return subsets(t, k - 1).map((s) => [h].concat(s)).concat(subsets(t, k));
}
function sequences(arr, k) { // secuencias inyectivas de longitud k en orden lexicográfico
  if (k === 0) return [[]];
  const out = [];
  arr.forEach((x, i) => { for (const s of sequences(arr.filter((_, j) => j !== i), k - 1)) out.push([x].concat(s)); });
  return out;
}
// Subconjuntos S1 de tamaño p de una lista ordenada (BSN = índice + 1) en el orden de los intercambios (art. 4.3).
function s1Order(list, p) {
  const bsn = (x) => list.indexOf(x) + 1;
  const orig = list.slice(0, p);
  const key = (S) => {
    const out = orig.filter((x) => !S.includes(x)).map(bsn), inn = S.filter((x) => !orig.includes(x)).map(bsn);
    return { k: out.length, d: inn.reduce((a, b) => a + b, 0) - out.reduce((a, b) => a + b, 0), out: out.sort((a, b) => b - a), inn: inn.sort((a, b) => a - b) };
  };
  return subsets(list, p).map((S) => ({ S, key: key(S) })).sort((x, y) => x.key.k - y.key.k || x.key.d - y.key.d ||
    cmp(y.key.out, x.key.out) || cmp(x.key.inn, y.key.inn)).map((x) => x.S);
}

function refPair(players, rounds, opts = {}) {
  const pts = C.pointsOf(opts);
  const initial = opts.initialColour || 'W';
  const { st, n } = refState(players, rounds, opts);
  const byes = opts.byes || {};
  const P = players.filter((p) => p.active !== false && !(String(p.id) in byes)).map((p) => st.get(p.id))
    .sort((a, b) => b.score - a.score || a.tpn - b.tpn);
  const rank = new Map(P.map((p, i) => [p.id, i]));
  const higher = (a, b) => (rank.get(a.id) < rank.get(b.id) ? [a, b] : [b, a]);
  const legal = (a, b) => {
    if (a.met.has(b.id)) return false;
    const pa = prefOf(a.cols), pb = prefOf(b.cols);
    return !(!a.top && !b.top && pa.s === 3 && pb.s === 3 && pa.c === pb.c);
  };
  const memo = new Map();
  // Puntuación mínima del PAB en una compleción de `list` (−1 sin PAB); null si no hay compleción legal.
  function completion(list) {
    const key = list.map((p) => p.id).sort().join(',');
    if (memo.has(key)) return memo.get(key);
    const perfect = (l) => {
      if (!l.length) return true;
      const [h, ...t] = l;
      return t.some((x) => legal(h, x) && perfect(t.filter((y) => y !== x)));
    };
    let res = null;
    if (list.length % 2 === 0) res = perfect(list) ? -1 : null;
    else for (const x of list) if (!x.noPab && perfect(list.filter((y) => y !== x)) && (res === null || x.score < res)) res = x.score;
    memo.set(key, res);
    return res;
  }
  const groups = [];
  for (const p of P) { if (!groups.length || groups[groups.length - 1][0].score !== p.score) groups.push([]); groups[groups.length - 1].push(p); }

  // Todos los candidatos de un bracket, en orden de generación.
  function* candidates(mdps, residents) {
    for (let m1 = Math.min(mdps.length, residents.length); m1 >= 0; m1--) {
      const sets = subsets(mdps, m1).sort((x, y) => cmp(x.map((p) => rank.get(p.id)), y.map((p) => rank.get(p.id))));
      for (const S1 of sets) for (const partners of sequences(residents, m1)) {
        const mdpPairs = S1.map((m, i) => [m, partners[i], true]);
        if (mdpPairs.some(([a, b]) => !legal(a, b))) continue;
        const rem = residents.filter((r) => !partners.includes(r));
        const limbo = mdps.filter((m) => !S1.includes(m));
        for (let pR = Math.floor(rem.length / 2); pR >= 0; pR--) for (const A of s1Order(rem, pR)) {
          const B = rem.filter((x) => !A.includes(x));
          for (const seq of sequences(B, pR)) {
            const pairs = mdpPairs.concat(A.map((a, i) => [a, seq[i], false]));
            if (pairs.some(([a, b]) => !legal(a, b))) continue;
            yield { pairs, D: limbo.concat(B.filter((b) => !seq.includes(b))), mdpIds: new Set(mdps.map((m) => m.id)) };
          }
        }
      }
    }
  }
  const scoresDesc = (D) => D.map((p) => p.score).sort((a, b) => b - a);
  function c8For(D, g) {
    const next = groups[g + 1];
    const lowerNext = [].concat(...groups.slice(g + 2));
    let best = null;
    for (const c of candidates(D.slice().sort((a, b) => rank.get(a.id) - rank.get(b.id)), next)) {
      const c5 = completion(c.D.concat(lowerNext));
      if (c5 === null) continue;
      const v = [c5, c.D.length, scoresDesc(c.D)];
      if (!best || cmp(v, best) < 0) best = v;
    }
    return best || [Infinity];
  }
  function quality(c, nextScore) {
    const v = [0, 0, 0, 0, 0, 0, 0, 0, [], [], [], []];
    for (const [x, y, mdp] of c.pairs) {
      const [h, l] = higher(x, y);
      const ch = colourOf(h, l, initial);
      for (const [p, col] of [[h, ch], [l, flip(ch)]]) {
        const pr = prefOf(p.cols);
        if (pr.c && pr.c !== col) { v[2]++; if (pr.s >= 2) v[3]++; }
        if (h.top || l.top) {
          const cols = p.cols.concat(col), L = cols.length;
          if (Math.abs(cols.reduce((a, k) => a + (k === 'W' ? 1 : -1), 0)) > 2) v[0]++;
          if (L >= 3 && cols[L - 1] === cols[L - 2] && cols[L - 2] === cols[L - 3]) v[1]++;
        }
      }
      if (mdp) {
        const d = h.score - l.score;
        if (l.fl[n - 2] === 'U') { v[5]++; v[9].push(d); }
        if (l.fl[n - 3] === 'U') { v[7]++; v[11].push(d); }
        if (h.fl[n - 2] === 'D') v[8].push(d);
        if (h.fl[n - 3] === 'D') v[10].push(d);
      }
    }
    for (const p of c.D) {
      if (!c.mdpIds.has(p.id)) { if (p.fl[n - 2] === 'D') v[4]++; if (p.fl[n - 3] === 'D') v[6]++; }
      else { if (p.fl[n - 2] === 'D') v[8].push(p.score - nextScore); if (p.fl[n - 3] === 'D') v[10].push(p.score - nextScore); }
    }
    for (let i = 8; i < 12; i++) v[i].sort((a, b) => b - a);
    return v;
  }

  if (completion(P) === null) return null;
  let mdps = [];
  const out = [];
  for (let g = 0; g < groups.length; g++) {
    const lower = [].concat(...groups.slice(g + 1));
    const nextScore = groups[g + 1] ? groups[g + 1][0].score : groups[g][0].score - 1;
    const c8memo = new Map();
    let best = null;
    for (const c of candidates(mdps, groups[g])) {
      const c5 = completion(c.D.concat(lower));
      if (c5 === null) continue;
      const k = c.D.map((p) => p.id).sort().join(',');
      if (groups[g + 1] && !c8memo.has(k)) c8memo.set(k, c8For(c.D, g));
      const c8 = groups[g + 1] ? c8memo.get(k) : [];
      const c9 = groups[g + 1] ? 0 : (c.D.length === 1 ? c.D[0].unplayed : 0);
      const v = [c5, c.D.length, scoresDesc(c.D), c8, c9].concat(quality(c, nextScore));
      if (!best || cmp(v, best.v) < 0) best = { v, c };
    }
    if (!best) return null;
    for (const [x, y] of best.c.pairs) {
      const [h, l] = higher(x, y);
      const ch = colourOf(h, l, initial);
      out.push(ch === 'W' ? [h.id, l.id] : [l.id, h.id]);
    }
    mdps = best.c.D.sort((a, b) => rank.get(a.id) - rank.get(b.id));
  }
  if (mdps.length > 1) return null;
  return { pairs: out, pab: mdps.length ? mdps[0].id : null };
}

module.exports = { refPair };
