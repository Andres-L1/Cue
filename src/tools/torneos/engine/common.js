// Torneos · motor: datos comunes (sin Electron, sin red ni DOM). Resultados, puntos, TPN y registro por ronda.
// Jugador { id, name, rating|null, fideId?, active }; ronda { n, pairings: [{ board, white, black|null, result, bye? }] }.
(function (root) {
  const DEFAULT_POINTS = { win: 1, draw: 0.5, loss: 0, bye: 1 };
  const RESULTS = ['1-0', '0-1', '1/2-1/2', '+--', '--+', '-/-'];
  const BYES = ['pab', 'half', 'zero', 'full'];
  const fail = (msg) => { throw new Error(msg); };

  function pointsOf(opts) {
    const p = Object.assign({}, DEFAULT_POINTS, opts && opts.points);
    for (const k of Object.keys(DEFAULT_POINTS)) if (typeof p[k] !== 'number' || !isFinite(p[k])) fail(`Puntuación no válida para «${k}».`);
    return p;
  }

  function checkPlayers(players) {
    if (!Array.isArray(players)) fail('La lista de jugadores no es válida.');
    const seen = new Set();
    for (const p of players) {
      if (!p || (typeof p.id !== 'string' && typeof p.id !== 'number') || p.id === '') fail('Hay un jugador sin identificador.');
      if (seen.has(p.id)) fail(`Identificador de jugador repetido: ${p.id}.`);
      seen.add(p.id);
      if (p.rating != null && (typeof p.rating !== 'number' || !isFinite(p.rating))) fail(`Rating no válido para ${p.name || p.id}.`);
    }
  }

  // TPN (C.04.2 art. 2): rating descendente (sin rating al final), luego nombre y luego orden de alta.
  function tpnMap(players) {
    checkPlayers(players);
    const order = players.map((p, i) => ({ p, i })).sort((a, b) => {
      const ra = a.p.rating == null ? -Infinity : a.p.rating, rb = b.p.rating == null ? -Infinity : b.p.rating;
      if (ra !== rb) return rb - ra;
      const byName = String(a.p.name || '').localeCompare(String(b.p.name || ''), 'es', { sensitivity: 'base' });
      return byName || a.i - b.i;
    });
    const map = new Map();
    order.forEach((o, k) => map.set(o.p.id, k + 1));
    return map;
  }

  // Registro de cada jugador en una ronda. kind: game | forfeitWin | forfeitLoss | doubleForfeit | pab | half | zero | full | absent | pending
  // frac = resultado en escala 1/½/0 (Sonneborn-Berger, puntos estándar); played = partida jugada sobre el tablero.
  function recordsOf(players, rounds, opts) {
    const pts = pointsOf(opts);
    const ids = new Set(players.map((p) => p.id));
    if (!Array.isArray(rounds)) fail('La lista de rondas no es válida.');
    const recs = new Map(players.map((p) => [p.id, []]));
    rounds.forEach((r, ri) => {
      if (!r || r.n !== ri + 1 || !Array.isArray(r.pairings)) fail(`La ronda ${ri + 1} no es válida (número o mesas).`);
      const inRound = new Set();
      const put = (id, rec) => {
        if (!ids.has(id)) fail(`Ronda ${r.n}: jugador desconocido ${id}.`);
        if (inRound.has(id)) fail(`Ronda ${r.n}: el jugador ${id} aparece dos veces.`);
        inRound.add(id);
        recs.get(id).push(Object.assign({ round: r.n }, rec));
      };
      for (const m of r.pairings) {
        if (m.black == null) {
          if (!BYES.includes(m.bye)) fail(`Ronda ${r.n}, mesa ${m.board}: falta el rival o el tipo de bye.`);
          const v = { pab: [pts.bye, 1], full: [pts.win, 1], half: [pts.draw, 0.5], zero: [0, 0] }[m.bye];
          put(m.white, { opp: null, colour: null, kind: m.bye, pts: v[0], frac: v[1], played: false });
          continue;
        }
        if (m.white === m.black) fail(`Ronda ${r.n}, mesa ${m.board}: un jugador contra sí mismo.`);
        if (m.result == null) {
          put(m.white, { opp: m.black, colour: 'W', kind: 'pending', pts: 0, frac: 0, played: false });
          put(m.black, { opp: m.white, colour: 'B', kind: 'pending', pts: 0, frac: 0, played: false });
          continue;
        }
        if (!RESULTS.includes(m.result)) fail(`Ronda ${r.n}, mesa ${m.board}: resultado no válido «${m.result}».`);
        const g = (colour, k, p, f, played) => ({ colour, kind: k, pts: p, frac: f, played });
        const res = {
          '1-0': [g('W', 'game', pts.win, 1, true), g('B', 'game', pts.loss, 0, true)],
          '0-1': [g('W', 'game', pts.loss, 0, true), g('B', 'game', pts.win, 1, true)],
          '1/2-1/2': [g('W', 'game', pts.draw, 0.5, true), g('B', 'game', pts.draw, 0.5, true)],
          '+--': [g('W', 'forfeitWin', pts.win, 1, false), g('B', 'forfeitLoss', 0, 0, false)],
          '--+': [g('W', 'forfeitLoss', 0, 0, false), g('B', 'forfeitWin', pts.win, 1, false)],
          '-/-': [g('W', 'doubleForfeit', 0, 0, false), g('B', 'doubleForfeit', 0, 0, false)],
        }[m.result];
        put(m.white, Object.assign({ opp: m.black }, res[0]));
        put(m.black, Object.assign({ opp: m.white }, res[1]));
      }
      for (const id of ids) if (!inRound.has(id)) recs.get(id).push({ round: r.n, opp: null, colour: null, kind: 'absent', pts: 0, frac: 0, played: false });
    });
    return recs;
  }

  function pendingBoards(rounds) {
    const out = [];
    for (const r of rounds || []) for (const m of r.pairings || []) if (m.black != null && m.result == null) out.push({ round: r.n, board: m.board });
    return out;
  }

  const api = { DEFAULT_POINTS, RESULTS, BYES, fail, pointsOf, checkPlayers, tpnMap, recordsOf, pendingBoards };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TorneosCommon = api;
})(this);
