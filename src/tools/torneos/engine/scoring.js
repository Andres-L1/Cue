// Torneos · motor: clasificación y desempates (FIDE C.07, versión 2026-03-01). Lógica pura.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const C = isNode ? require('./common.js') : root.TorneosCommon;
  const fail = C.fail;
  const TIEBREAKS = ['buchholzCut1', 'buchholz', 'buchholzMedian', 'sonnebornBerger', 'directEncounter', 'wins', 'gamesWon', 'blacks', 'progressive', 'standardPoints'];
  const VUR_KINDS = ['half', 'zero', 'absent', 'forfeitLoss', 'doubleForfeit'];

  // Categoría del art. 16.2 de una ronda no jugada (null si se jugó).
  function category(list, i) {
    const k = list[i].kind;
    if (k === 'game') return null;
    if (k === 'pab' || k === 'full') return 1;
    if (k === 'forfeitWin') return 2;
    if (k === 'forfeitLoss' || k === 'doubleForfeit') return 4;
    return list.slice(i + 1).some((r) => !VUR_KINDS.includes(r.kind)) ? 3 : 5;
  }

  // standings → [{ rank, id, name, points, tiebreaks: { nombre: valor } }] ordenado.
  function standings(players, rounds, opts = {}) {
    const pts = C.pointsOf(opts);
    const tbs = opts.tiebreaks || ['buchholzCut1', 'buchholz', 'sonnebornBerger'];
    for (const t of tbs) if (!TIEBREAKS.includes(t)) fail(`Desempate desconocido: «${t}».`);
    let used = rounds;
    const pend = C.pendingBoards(rounds);
    if (pend.length) {
      if (!opts.ignorePending) fail(`Faltan resultados en la ronda ${pend[0].round}. Complétalos o calcula la clasificación sin esa ronda.`);
      used = rounds.filter((r) => !pend.some((p) => p.round === r.n));
      used = used.map((r, i) => Object.assign({}, r, { n: i + 1 }));
    }
    const recs = C.recordsOf(players, used, opts);
    const tpn = C.tpnMap(players);
    const R = used.length;
    const score = new Map(), adjusted = new Map();
    for (const p of players) {
      const list = recs.get(p.id);
      score.set(p.id, list.reduce((s, r) => s + r.pts, 0));
      adjusted.set(p.id, list.reduce((s, r, i) => s + (category(list, i) === 5 ? pts.draw : r.pts), 0));
    }
    // Aportaciones de cada ronda para Buchholz / SB (art. 16.3–16.4).
    function contributions(id) {
      const list = recs.get(id), own = score.get(id);
      return list.map((r, i) => {
        const cat = category(list, i);
        if (cat == null) return { v: adjusted.get(r.opp), pts: r.pts, vur: false };
        const cap = cat === 2 || cat === 4 ? adjusted.get(r.opp) : pts.draw * R;
        return { v: Math.min(own, cap), pts: r.pts, vur: VUR_KINDS.includes(r.kind) };
      });
    }
    const cutLowest = (cs) => {
      if (!cs.length) return cs;
      const pool = cs.some((c) => c.vur) ? cs.filter((c) => c.vur) : cs;
      const low = pool.reduce((m, c) => (c.v < m.v ? c : m), pool[0]);
      return cs.filter((c) => c !== low);
    };
    const sum = (cs) => cs.reduce((s, c) => s + c.v, 0);
    const value = {
      buchholz: (id) => sum(contributions(id)),
      buchholzCut1: (id) => sum(cutLowest(contributions(id))),
      buchholzMedian: (id) => {
        const cs = cutLowest(contributions(id));
        if (!cs.length) return 0;
        const hi = cs.reduce((m, c) => (c.v > m.v ? c : m), cs[0]);
        return sum(cs.filter((c) => c !== hi));
      },
      // Art. 9.1: puntuación del rival × puntos obtenidos contra él (los configurados; con 1/½/0 es lo clásico).
      sonnebornBerger: (id) => contributions(id).reduce((s, c) => s + c.v * c.pts, 0),
      wins: (id) => recs.get(id).filter((r) => r.kind !== 'pending' && pts.win > 0 && r.pts === pts.win).length,
      // Art. 7.7: 1 si supera al rival previsto (o, sin jugar, a las tablas), ½ si iguala, 0 si queda por debajo.
      standardPoints: (id) => recs.get(id).reduce((s, r, i) => {
        if (r.kind === 'absent' || r.kind === 'pending') return s;
        const ref = r.opp == null ? pts.draw : recs.get(r.opp)[i].pts;
        return s + (r.pts > ref ? 1 : r.pts === ref ? 0.5 : 0);
      }, 0),
      gamesWon: (id) => recs.get(id).filter((r) => r.played && r.frac === 1).length,
      blacks: (id) => recs.get(id).filter((r) => r.played && r.colour === 'B').length,
      progressive: (id) => { let acc = 0, s = 0; for (const r of recs.get(id)) { acc += r.pts; s += acc; } return s; },
    };

    // Encuentro directo (art. 6) dentro de un grupo de empatados: devuelve id → valor (mayor es mejor).
    function directEncounter(group) {
      const ids = new Set(group.map((p) => p.id));
      const mini = new Map(group.map((p) => [p.id, 0]));
      const met = new Map();
      for (const p of group) {
        const byOpp = new Map();
        for (const r of recs.get(p.id)) if (r.played && ids.has(r.opp)) {
          if (!byOpp.has(r.opp)) byOpp.set(r.opp, []);
          byOpp.get(r.opp).push(r.pts);
        }
        for (const [o, list] of byOpp) { mini.set(p.id, mini.get(p.id) + list.reduce((a, b) => a + b, 0) / list.length); met.set(p.id + '|' + o, true); }
      }
      const allMet = group.every((a) => group.every((b) => a === b || met.get(a.id + '|' + b.id)));
      if (allMet) return mini;
      const out = new Map(group.map((p) => [p.id, 0]));
      let rest = group.slice(), top = group.length;
      for (;;) {
        const maxPossible = (p) => mini.get(p.id) + rest.filter((o) => o !== p && !met.get(p.id + '|' + o.id)).length * pts.win;
        const leader = rest.find((p) => rest.every((o) => o === p || mini.get(p.id) > maxPossible(o)));
        if (!leader || rest.length < 2) break;
        out.set(leader.id, top--);
        rest = rest.filter((p) => p !== leader);
      }
      return out;
    }

    const rows = players.map((p) => ({ id: p.id, name: p.name, rating: p.rating == null ? null : p.rating, tpn: tpn.get(p.id), points: score.get(p.id), tiebreaks: {} }));
    for (const r of rows) for (const t of tbs) if (t !== 'directEncounter') r.tiebreaks[t] = value[t](r.id);
    const split = (group, key) => {
      const sorted = group.slice().sort((a, b) => key(b) - key(a));
      const out = [];
      for (const r of sorted) { if (out.length && key(out[out.length - 1][0]) === key(r)) out[out.length - 1].push(r); else out.push([r]); }
      return out;
    };
    let groups = split(rows, (r) => r.points);
    for (const t of tbs) {
      const next = [];
      for (const g of groups) {
        if (g.length < 2) { next.push(g); continue; }
        if (t !== 'directEncounter') { next.push(...split(g, (r) => r.tiebreaks[t])); continue; }
        const refine = (sub) => {
          const de = directEncounter(sub);
          for (const r of sub) r.tiebreaks.directEncounter = de.get(r.id);
          const parts = split(sub, (r) => de.get(r.id));
          for (const part of parts) if (part.length > 1 && part.length < sub.length) refine(part); else next.push(part);
        };
        refine(g);
      }
      groups = next;
    }
    const out = [];
    for (const g of groups) {
      const rank = out.length + 1;
      for (const r of g.sort((a, b) => a.tpn - b.tpn)) out.push(Object.assign(r, { rank }));
    }
    for (const r of out) if (tbs.includes('directEncounter') && r.tiebreaks.directEncounter == null) r.tiebreaks.directEncounter = 0;
    return out;
  }

  const api = { standings, TIEBREAKS, category };
  if (isNode) module.exports = api;
  else root.TorneosScoring = api;
})(this);
