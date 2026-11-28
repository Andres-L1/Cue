// Torneos · motor: sistema suizo FIDE (holandés), C.04.3 vigente desde 2026-02-01. Lógica pura.
// Ver docs/torneos-motor-reglas.md (criterios, orden de generación de candidatos e interpretaciones).
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const C = isNode ? require('./common.js') : root.TorneosCommon;
  const { maxMatching, maxWeightMatching } = isNode ? require('./matching.js') : root.TorneosMatching;
  const fail = C.fail;
  const QUICK = 20000;    // nodos de la búsqueda directa; si no basta, se pasa al método exacto con emparejamiento ponderado
  const BUDGET = 400000;  // nodos/particiones del método exacto antes de quedarse con el mejor candidato hallado (se avisa)

  // ---------- Color ----------
  // Preferencia (C.04.3 art. 1.7) a partir de los colores jugados ('W'/'B'); strength 3 absoluta, 2 fuerte, 1 suave.
  function colourPref(cols) {
    const n = cols.length;
    if (!n) return { pref: null, strength: 0, cd: 0 };
    let cd = 0;
    for (const c of cols) cd += c === 'W' ? 1 : -1;
    const last = cols[n - 1], twoSame = n >= 2 && cols[n - 2] === last;
    if (cd > 1) return { pref: 'B', strength: 3, cd };
    if (cd < -1) return { pref: 'W', strength: 3, cd };
    if (twoSame) return { pref: last === 'W' ? 'B' : 'W', strength: 3, cd };
    if (cd !== 0) return { pref: cd > 0 ? 'B' : 'W', strength: 2, cd };
    return { pref: last === 'W' ? 'B' : 'W', strength: 1, cd };
  }
  const opposite = (c) => (c === 'W' ? 'B' : 'W');

  // Art. 5.2: color del mejor clasificado `a` frente a `b`.
  function allocate(a, b, initial) {
    const pa = a.pref, pb = b.pref;
    if (pa.pref && pb.pref && pa.pref !== pb.pref) return pa.pref;
    if (pa.pref && !pb.pref) return pa.pref;
    if (!pa.pref && pb.pref) return opposite(pb.pref);
    if (pa.pref && pb.pref) {
      if (pa.strength !== pb.strength) return pa.strength > pb.strength ? pa.pref : opposite(pb.pref);
      if (pa.strength === 3 && Math.abs(pa.cd) !== Math.abs(pb.cd)) return Math.abs(pa.cd) > Math.abs(pb.cd) ? pa.pref : opposite(pb.pref);
    }
    for (let i = 1; i <= Math.min(a.cols.length, b.cols.length); i++) {
      const ca = a.cols[a.cols.length - i], cb = b.cols[b.cols.length - i];
      if (ca !== cb) return opposite(ca);
    }
    if (pa.pref) return pa.pref;
    return a.tpn % 2 === 1 ? initial : opposite(initial);
  }

  // ---------- Estado previo a la ronda ----------
  function requestedByes(players, n, opts) {
    const byes = new Map();
    for (const p of players) for (const b of p.byeRounds || []) {
      const r = typeof b === 'number' ? b : b && b.n;
      if (r === n) byes.set(p.id, (b && b.type) || 'half');
    }
    const byKey = new Map(players.map((p) => [String(p.id), p.id]));
    for (const [k, t] of Object.entries((opts && opts.byes) || {})) {
      if (!byKey.has(k)) fail(`Bye solicitado para un jugador desconocido: ${k}.`);
      byes.set(byKey.get(k), t);
    }
    for (const [id, t] of byes) if (!['half', 'zero', 'full'].includes(t)) fail(`Tipo de bye solicitado no válido para ${id}: «${t}».`);
    return byes;
  }

  function buildState(players, rounds, opts) {
    const pts = C.pointsOf(opts);
    const pend = C.pendingBoards(rounds);
    if (pend.length) fail(`Faltan resultados en la ronda ${pend[0].round} (mesa${pend.length > 1 ? 's' : ''} ${pend.map((x) => x.board).join(', ')}). Complétalos antes de emparejar la siguiente.`);
    const recs = C.recordsOf(players, rounds, opts);
    const tpn = C.tpnMap(players);
    const n = rounds.length + 1;
    const total = opts && opts.totalRounds;
    const state = new Map();
    for (const p of players) state.set(p.id, { id: p.id, name: p.name, tpn: tpn.get(p.id), score: 0, cols: [], floats: [], opps: new Set(), pabBlocked: false, unplayed: 0 });
    for (let r = 0; r < rounds.length; r++) {
      const before = new Map([...state].map(([id, s]) => [id, s.score]));
      for (const [id, s] of state) {
        const rec = recs.get(id)[r];
        let fl = null;
        if (rec.played) {
          const so = before.get(rec.opp);
          if (before.get(id) !== so) fl = before.get(id) > so ? 'D' : 'U';
          s.cols.push(rec.colour);
          s.opps.add(rec.opp);
        } else {
          s.unplayed++;
          if (rec.pts > pts.loss) fl = 'D';
          if (rec.pts >= pts.win && pts.win > 0) s.pabBlocked = true;
        }
        if (rec.kind === 'pab') s.pabBlocked = true;
        s.floats.push(fl);
        s.score += rec.pts;
      }
    }
    for (const s of state.values()) {
      s.pref = colourPref(s.cols);
      s.top = !!(total && n === total && s.score > 0.5 * pts.win * (n - 1));
    }
    return { state, n, pts };
  }

  // ---------- Holandés ----------
  function dutchRound(P, ctx) {
    const { n, initial } = ctx;
    const quick = ctx.searchLimit == null ? QUICK : ctx.searchLimit;
    const warnings = [];
    P = P.slice().sort((a, b) => b.score - a.score || a.tpn - b.tpn);
    P.forEach((p, i) => { p.ix = i; });
    const N = P.length;
    const compat = P.map((a) => P.map((b) => a !== b && !a.opps.has(b.id) &&
      !(!a.top && !b.top && a.pref.strength === 3 && b.pref.strength === 3 && a.pref.pref === b.pref.pref)));
    const scoreDesc = (list) => list.map((p) => p.score).sort((x, y) => y - x);
    const keyOf = (list) => list.map((p) => p.ix).sort((x, y) => x - y).join(',');

    // C4/C5 para el resto de la ronda: R = D ∪ lower. Arranque en caliente con el emparejamiento de `lower`.
    function makeRest(lower) {
      const L = lower.length, pos = new Map(lower.map((p, i) => [p.ix, i]));
      const adjL = lower.map((a) => lower.filter((b) => compat[a.ix][b.ix]).map((b) => pos.get(b.ix)));
      const base = maxMatching(L, adjL).match;
      const cache = new Map();
      return function rest(D) {
        const key = keyOf(D);
        if (cache.has(key)) return cache.get(key);
        const nR = L + D.length, R = lower.concat(D);
        const extra = lower.map(() => []);
        const adj = adjL.slice();
        D.forEach((d, k) => {
          const v = L + k, list = [];
          R.forEach((x, j) => { if (j !== v && compat[d.ix][x.ix]) { list.push(j); if (j < L) extra[j].push(v); } });
          adj.push(list);
        });
        for (let j = 0; j < L; j++) if (extra[j].length) adj[j] = adjL[j].concat(extra[j]);
        const m = maxMatching(nR, adj, base.concat(D.map(() => -1)));
        const exposed = nR - 2 * m.size;
        let out;
        if (exposed === 0) out = { ok: true, c5: -1 };
        else if (exposed > 1) out = { ok: false };
        else {
          const used = m.outer(m.match.indexOf(-1));
          let best = Infinity;
          R.forEach((x, j) => { if (used[j] && !x.pabBlocked && x.score < best) best = x.score; });
          out = best === Infinity ? { ok: false } : { ok: true, c5: best };
        }
        cache.set(key, out);
        return out;
      };
    }

    // Conjuntos de downfloaters D óptimos por (C5, C6, C7) en un bracket (los MDP solo se emparejan con residentes).
    function floaterOptions(bracket, mdpSet, rest) {
      const all = rest(bracket);
      if (!all.ok) return [];
      let best = null, list = [];
      for (let k = bracket.length % 2; k <= bracket.length; k += 2) {
        combos(bracket.length, k, (idx) => {
          const inD = new Set(idx), D = idx.map((i) => bracket[i]);
          const inner = bracket.filter((_, i) => !inD.has(i));
          if (inner.length) {
            const adj = inner.map((a) => inner.map((b, j) => (compat[a.ix][b.ix] && !(mdpSet.has(a.ix) && mdpSet.has(b.ix)) ? j : -1)).filter((j) => j >= 0));
            if (maxMatching(inner.length, adj).size * 2 !== inner.length) return;
          }
          const r = rest(D);
          if (!r.ok) return;
          const vec = [r.c5, k].concat(scoreDesc(D));
          const c = best ? cmpArr(vec, best) : -1;
          if (c < 0) { best = vec; list = [{ D, vec }]; } else if (c === 0) list.push({ D, vec });
        });
        if (best && best[0] === all.c5) break;
      }
      return list;
    }

    function chooseFloaters(bracket, mdpSet, lower, nextRes) {
      let opts = floaterOptions(bracket, mdpSet, makeRest(lower));
      if (!opts.length) return opts;
      if (nextRes) {
        const nextSet = new Set(nextRes.map((p) => p.ix));
        const restNext = makeRest(lower.filter((p) => !nextSet.has(p.ix)));
        for (const o of opts) {
          const nb = o.D.concat(nextRes).sort((a, b) => a.ix - b.ix);
          const sub = floaterOptions(nb, new Set(o.D.map((p) => p.ix)), restNext);
          o.c8 = sub.length ? sub[0].vec : [Infinity];
        }
        const m = opts.reduce((acc, o) => (cmpArr(o.c8, acc) < 0 ? o.c8 : acc), opts[0].c8);
        opts = opts.filter((o) => cmpArr(o.c8, m) === 0);
      } else {
        for (const o of opts) o.c9 = o.D.length === 1 ? o.D[0].unplayed : 0;
        const m = Math.min(...opts.map((o) => o.c9));
        opts = opts.filter((o) => o.c9 === m);
      }
      return opts;
    }

    // Coste de calidad de una pareja (C10–C13, C15, C17–C21). a = mejor clasificado.
    const costCache = new Map();
    let nextScore = 0;
    function pairCost(a, b, mdp) {
      if (a.ix > b.ix) [a, b] = [b, a];
      const key = a.ix * 100000 + b.ix * 2 + (mdp ? 1 : 0);
      if (costCache.has(key)) return costCache.get(key);
      const ca = allocate(a, b, initial), cb = opposite(ca);
      const c = { white: ca === 'W' ? a : b, c10: 0, c11: 0, c12: 0, c13: 0, c15: 0, c17: 0, d18: null, d19: null, d20: null, d21: null };
      for (const [x, col] of [[a, ca], [b, cb]]) {
        if (x.pref.pref && x.pref.pref !== col) { c.c12++; if (x.pref.strength >= 2) c.c13++; }
        if (a.top || b.top) {
          const cd = x.pref.cd + (col === 'W' ? 1 : -1), L = x.cols.length;
          if (Math.abs(cd) > 2) c.c10++;
          if (L >= 2 && x.cols[L - 1] === col && x.cols[L - 2] === col) c.c11++;
        }
      }
      if (mdp) {
        const diff = a.score - b.score, f = (p, back) => p.floats[n - 1 - back];
        if (f(b, 1) === 'U') { c.c15 = 1; c.d19 = diff; }
        if (f(b, 2) === 'U') { c.c17 = 1; c.d21 = diff; }
        if (f(a, 1) === 'D') c.d18 = diff;
        if (f(a, 2) === 'D') c.d20 = diff;
      }
      costCache.set(key, c);
      return c;
    }
    function vectorOf(pairs, D, mdpSet, extra) {
      const v = [0, 0, 0, 0, 0, 0, 0, 0, [], [], [], []];
      for (const [a, b, mdp] of pairs) {
        const c = pairCost(a, b, mdp);
        v[0] += c.c10; v[1] += c.c11; v[2] += c.c12; v[3] += c.c13; v[5] += c.c15; v[7] += c.c17;
        if (c.d18 != null) v[8].push(c.d18);
        if (c.d19 != null) v[9].push(c.d19);
        if (c.d20 != null) v[10].push(c.d20);
        if (c.d21 != null) v[11].push(c.d21);
      }
      // MDP del Limbo: vuelve a bajar; su diferencia se mide contra el grupo siguiente (peor que emparejarlo aquí).
      if (D) for (const p of D) {
        if (!mdpSet.has(p.ix)) { if (p.floats[n - 2] === 'D') v[4]++; if (p.floats[n - 3] === 'D') v[6]++; }
        else { if (p.floats[n - 2] === 'D') v[8].push(p.score - nextScore); if (p.floats[n - 3] === 'D') v[10].push(p.score - nextScore); }
      }
      if (extra) { v[2] += extra[0]; v[3] += extra[1]; }
      for (let i = 8; i < 12; i++) v[i].sort((x, y) => y - x);
      return v;
    }
    const prefCounts = (list) => {
      let w = 0, b = 0, sw = 0, sb = 0;
      for (const p of list) if (p.pref.pref === 'W') { w++; if (p.pref.strength >= 2) sw++; } else if (p.pref.pref === 'B') { b++; if (p.pref.strength >= 2) sb++; }
      return [w, b, sw, sb];
    };
    const colourLB = (list, q, d) => {
      const [w, b, sw, sb] = prefCounts(list);
      return [Math.max(0, w - d - q) + Math.max(0, b - d - q), Math.max(0, sw - d - q) + Math.max(0, sb - d - q)];
    };

    // Búsqueda en el orden de generación de candidatos (art. 3.6/3.7/4) con poda; para al hallar el mínimo teórico.
    function searchBracket(bracket, mdps, residents, family, exact) {
      const limit = exact ? BUDGET : quick;
      const mdpSet = new Set(mdps.map((p) => p.ix));
      const famKeys = new Set(family.map((f) => keyOf(f.D)));
      const famD = family.map((f) => new Set(f.D.map((p) => p.ix)));
      const dSize = family[0].D.length, pairsTotal = (bracket.length - dSize) / 2;
      let lb = null;
      for (const f of family) {
        const inner = bracket.filter((p) => !f.D.includes(p));
        const v = vectorOf([], f.D, mdpSet, colourLB(inner, pairsTotal, 0));
        if (!lb || cmpArr(v, lb) < 0) lb = v;
      }
      let best = null, nodes = 0, stop = false;
      const paired = new Set();
      const famOk = (fams) => fams.some((s) => { for (const x of paired) if (s.has(x)) return false; return true; });

      const sets = [];
      for (const s of famD) {
        const S1 = mdps.filter((p) => !s.has(p.ix));
        const k = S1.map((p) => p.ix).join(',');
        if (!sets.some((x) => x.k === k)) sets.push({ k, S1 });
      }
      sets.sort((x, y) => cmpArr(x.S1.map((p) => p.ix), y.S1.map((p) => p.ix)));

      for (const { S1 } of sets) {
        if (stop) break;
        const limbo = mdps.filter((p) => !S1.includes(p));
        const limboKey = keyOf(limbo);
        const famHere = famD.filter((s) => keyOf(mdps.filter((p) => s.has(p.ix)).map((p) => p)) === limboKey);
        const pR = pairsTotal - S1.length;
        const pairs = [];
        const used = new Set();
        const dfsMdp = (i) => {
          if (stop) return;
          if (i === S1.length) { (exact ? remainderExact : remainder)(residents.filter((r) => !used.has(r.ix)), pR, limbo, pairs, famHere); return; }
          for (const r of residents) {
            if (stop) return;
            if (exact && nodes > limit && best) { stop = true; return; }
            if (used.has(r.ix) || !compat[S1[i].ix][r.ix]) continue;
            used.add(r.ix); paired.add(r.ix); pairs.push([S1[i], r, true]);
            if (famOk(famHere) && !prune(pairs, null)) dfsMdp(i + 1);
            pairs.pop(); used.delete(r.ix); paired.delete(r.ix);
          }
        };
        dfsMdp(0);
      }
      if (!exact && (nodes > limit || !best)) return searchBracket(bracket, mdps, residents, family, true);
      if (!best) fail('No se encontró un emparejamiento válido para un grupo de puntuación (error interno del motor).');
      if (nodes > limit) warnings.push(`Búsqueda limitada en el grupo de ${bracket[bracket.length - 1].score} puntos: se usó el mejor candidato hallado.`);
      return best;

      function prune(pairs, rem) {
        nodes++;
        if (!best) return false;
        const v = vectorOf(pairs, null, mdpSet, rem);
        return cmpArr(v, best.vec) >= 0;
      }

      function remainder(rem, pR, limbo, basePairs, famHere) {
        for (const S1 of exchanges(rem.length, pR)) {
          if (stop) return;
          if (nodes > limit) { stop = true; return; }
          const inS1 = new Set(S1.map((i) => rem[i].ix));
          const fams = famHere.filter((s) => { for (const x of s) if (inS1.has(x)) return false; return true; });
          if (!fams.length) continue;
          const A = S1.map((i) => rem[i]), B = rem.filter((p) => !inS1.has(p.ix));
          const pairs = basePairs.slice();
          const usedB = new Set();
          const dfs = (i) => {
            if (stop) return;
            if (i === A.length) {
              const D = limbo.concat(B.filter((p) => !usedB.has(p.ix)));
              if (!famKeys.has(keyOf(D))) return;
              const v = vectorOf(pairs, D, mdpSet);
              if (!best || cmpArr(v, best.vec) < 0) {
                best = { vec: v, pairs: pairs.slice(), D: D.slice().sort((a, b) => a.ix - b.ix) };
                if (cmpArr(v, lb) === 0) stop = true;
              }
              return;
            }
            for (let k = i + 1; k < A.length; k++) if (!B.some((b) => !usedB.has(b.ix) && compat[A[k].ix][b.ix])) return;
            for (const b of B) {
              if (stop) return;
              if (usedB.has(b.ix) || !compat[A[i].ix][b.ix]) continue;
              usedB.add(b.ix); paired.add(b.ix); pairs.push([A[i], b, false]);
              const left = rem.filter((p) => !inS1.has(p.ix) ? !usedB.has(p.ix) : A.indexOf(p) > i);
              if (famOk(fams) && !prune(pairs, colourLB(left, A.length - i - 1, dSize - limbo.length))) dfs(i + 1);
              pairs.pop(); usedB.delete(b.ix); paired.delete(b.ix);
              if (nodes > limit) { stop = true; return; }
            }
          };
          for (const a of A) paired.add(a.ix);
          if (famOk(fams)) dfs(0);
          for (const a of A) paired.delete(a.ix);
        }
      }

      // Método exacto para el resto: óptimo con emparejamiento ponderado (todas las particiones S1/S2 a la vez) y,
      // si mejora, el primer candidato que lo alcanza: primera partición (orden de intercambios) cuyo óptimo bipartito
      // lo iguala y, dentro de ella, la transposición lexicográficamente menor (se fija pareja a pareja comprobando).
      function remainderExact(rem, pR, limbo, basePairs, famHere) {
        const resD = famHere.filter((s) => { for (const x of paired) if (s.has(x)) return false; return true; })
          .map((s) => rem.filter((p) => s.has(p.ix)));
        let target = null;
        for (const Dres of resD) {
          const pp = optimalPairs(rem.filter((p) => !Dres.includes(p)), null);
          if (!pp) continue;
          const v = vectorOf(basePairs.concat(pp), limbo.concat(Dres), mdpSet);
          if (!target || cmpArr(v, target) < 0) target = v;
        }
        if (!target || (best && cmpArr(target, best.vec) >= 0)) return;
        for (const S1 of exchanges(rem.length, pR)) {
          if (++nodes > limit) { stop = true; return; }
          const A = S1.map((i) => rem[i]), inS1 = new Set(A.map((a) => a.ix));
          const B = rem.filter((p) => !inS1.has(p.ix));
          const Ds = resD.filter((Dres) => Dres.every((p) => !inS1.has(p.ix)));
          const reach = (fixed, usedB) => Ds.some((Dres) => {
            if (Dres.some((p) => usedB.has(p.ix))) return false;
            const pp = optimalPairs(A.slice(fixed.length).concat(B.filter((p) => !usedB.has(p.ix) && !Dres.includes(p))), inS1);
            return !!pp && cmpArr(vectorOf(basePairs.concat(fixed, pp), limbo.concat(Dres), mdpSet), target) === 0;
          });
          if (!Ds.length || !reach([], new Set())) continue;
          const fixed = [], usedB = new Set();
          for (let i = 0; i < A.length; i++) for (const b of B) {
            if (usedB.has(b.ix) || !compat[A[i].ix][b.ix]) continue;
            fixed.push([A[i], b, false]); usedB.add(b.ix);
            if (reach(fixed, usedB)) break;
            fixed.pop(); usedB.delete(b.ix);
          }
          const D = limbo.concat(B.filter((p) => !usedB.has(p.ix)));
          best = { vec: target, pairs: basePairs.concat(fixed), D: D.sort((a, b) => a.ix - b.ix) };
          if (cmpArr(target, lb) === 0) stop = true;
          return;
        }
      }
    }

    // Emparejamiento perfecto de coste mínimo (C10–C13, lexicográfico) entre `xs`; `side` = solo parejas S1–S2.
    const ENC = [Math.pow(256, 3), Math.pow(256, 2), 256, 1], TOP = Math.pow(256, 4);
    function optimalPairs(xs, side) {
      if (!xs.length) return [];
      const edges = [];
      for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
        const a = xs[i], b = xs[j];
        if (!compat[a.ix][b.ix] || (side && side.has(a.ix) === side.has(b.ix))) continue;
        const c = pairCost(a, b, false);
        edges.push([i, j, 2 * (TOP - (c.c10 * ENC[0] + c.c11 * ENC[1] + c.c12 * ENC[2] + c.c13 * ENC[3]))]);
      }
      const mate = maxWeightMatching(xs.length, edges, true);
      if (mate.some((m) => m === -1)) return null;
      const out = [];
      mate.forEach((m, i) => { if (m > i) out.push([xs[i], xs[m], false]); });
      return out;
    }

    // Recorrido de brackets de arriba abajo.
    const groups = [];
    for (const p of P) { if (!groups.length || groups[groups.length - 1][0].score !== p.score) groups.push([]); groups[groups.length - 1].push(p); }
    if (!makeRest(P)([]).ok) fail('No existe ningún emparejamiento que cumpla los criterios absolutos (nadie repite rival, un solo bye por jugador, colores). Lo decide el árbitro.');
    let mdps = [];
    const out = [];
    for (let g = 0; g < groups.length; g++) {
      const residents = groups[g];
      nextScore = groups[g + 1] ? groups[g + 1][0].score : residents[0].score - 1;
      const bracket = mdps.concat(residents).sort((a, b) => a.ix - b.ix);
      const lower = [].concat(...groups.slice(g + 1));
      const mdpSet = new Set(mdps.map((p) => p.ix));
      const family = chooseFloaters(bracket, mdpSet, lower, groups[g + 1] || null);
      if (!family.length) fail('No existe ningún emparejamiento válido para completar la ronda. Lo decide el árbitro.');
      const res = searchBracket(bracket, mdps, residents, family);
      for (const [a, b, mdp] of res.pairs) {
        const w = pairCost(a, b, mdp).white;
        out.push({ white: w, black: w === a ? b : a });
      }
      mdps = res.D;
    }
    if (mdps.length > 1) fail('No existe ningún emparejamiento válido para completar la ronda. Lo decide el árbitro.');
    return { pairs: out, pab: mdps[0] || null, warnings };
  }

  // ---------- Combinatoria ----------
  function combos(n, k, fn) {
    const idx = [];
    const rec = (start) => {
      if (idx.length === k) { fn(idx.slice()); return; }
      for (let i = start; i <= n - (k - idx.length); i++) { idx.push(i); rec(i + 1); idx.pop(); }
    };
    rec(0);
  }
  function listCombos(arr, k) { const out = []; combos(arr.length, k, (ix) => out.push(ix.map((i) => arr[i]))); return out; }
  // Conjuntos S1 en el orden de los intercambios (art. 4.3). Índices 0..n-1 = números de bracket − 1.
  function* exchanges(n, p) {
    const S1 = [...Array(p).keys()], S2 = [...Array(n - p).keys()].map((i) => i + p);
    yield S1;
    for (let k = 1; k <= Math.min(p, n - p); k++) {
      const outs = listCombos(S1, k), ins = listCombos(S2, k);
      const list = [];
      for (const o of outs) for (const i of ins) list.push({ o, i, d: i.reduce((s, x) => s + x, 0) - o.reduce((s, x) => s + x, 0) });
      list.sort((x, y) => x.d - y.d || cmpArr(y.o.slice().reverse(), x.o.slice().reverse()) || cmpArr(x.i, y.i));
      for (const e of list) yield S1.filter((x) => !e.o.includes(x)).concat(e.i).sort((a, b) => a - b);
    }
  }
  // Comparación lexicográfica de vectores (números o listas, las listas se rellenan con ceros).
  function cmpArr(a, b) {
    const n = Math.max(a.length, b.length);
    for (let i = 0; i < n; i++) {
      const x = a[i], y = b[i];
      if (Array.isArray(x) || Array.isArray(y)) { const c = cmpArr(x || [], y || []); if (c) return c; continue; }
      const xv = x == null ? 0 : x, yv = y == null ? 0 : y;
      if (xv !== yv) return xv < yv ? -1 : 1;
    }
    return 0;
  }

  // ---------- API ----------
  // swissPair → { n, pairings, warnings } (y secondLeg con colores invertidos si opts.twoGames).
  function swissPair(players, rounds, opts = {}) {
    const method = opts.method || 'dutch';
    if (method !== 'dutch') fail(`Método de emparejamiento no disponible: «${method}». Solo está verificado el holandés FIDE.`);
    const initial = opts.initialColour || 'W';
    if (initial !== 'W' && initial !== 'B') fail('El color inicial debe ser «W» o «B».');
    const { state, n } = buildState(players, rounds, opts);
    const byes = requestedByes(players, n, opts);
    const P = players.filter((p) => p.active !== false && !byes.has(p.id)).map((p) => state.get(p.id));
    const res = P.length ? dutchRound(P, { n, initial, searchLimit: opts.searchLimit }) : { pairs: [], pab: null, warnings: [] };
    const sum = (m) => m.white.score + m.black.score;
    res.pairs.sort((x, y) => Math.max(y.white.score, y.black.score) - Math.max(x.white.score, x.black.score) || sum(y) - sum(x) ||
      Math.min(x.white.tpn, x.black.tpn) - Math.min(y.white.tpn, y.black.tpn));
    const pairings = res.pairs.map((m, i) => ({ board: i + 1, white: m.white.id, black: m.black.id, result: null }));
    if (res.pab) pairings.push({ board: pairings.length + 1, white: res.pab.id, black: null, result: null, bye: 'pab' });
    for (const p of players) if (p.active !== false && byes.has(p.id)) pairings.push({ board: pairings.length + 1, white: p.id, black: null, result: null, bye: byes.get(p.id) });
    const round = { n, pairings, warnings: res.warnings };
    if (opts.twoGames) round.secondLeg = { n: n + 1, pairings: pairings.map((m) => (m.black == null ? Object.assign({}, m) : Object.assign({}, m, { white: m.black, black: m.white }))) };
    return round;
  }

  const api = { swissPair, colourPref, allocate, buildState, exchanges, cmpArr };
  if (isNode) module.exports = api;
  else root.TorneosSwiss = api;
})(this);
