// Torneos · motor: validador independiente del emparejador (no usa swiss.js). Revisa una ronda propuesta.
// validatePairing → [{ code, message, ids }] (vacío = cumple los criterios absolutos); qualityReport → métricas de calidad.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const C = isNode ? require('./common.js') : root.TorneosCommon;

  function history(players, rounds, opts) {
    const pts = C.pointsOf(opts);
    const recs = C.recordsOf(players, rounds, opts);
    const h = new Map();
    for (const p of players) {
      const list = recs.get(p.id);
      const cols = list.filter((r) => r.played).map((r) => r.colour);
      h.set(p.id, {
        score: list.reduce((s, r) => s + r.pts, 0),
        cols,
        met: new Set(list.filter((r) => r.played).map((r) => r.opp)),
        noPab: list.some((r) => r.kind === 'pab' || (!r.played && pts.win > 0 && r.pts >= pts.win)),
      });
    }
    const n = rounds.length + 1, total = opts && opts.totalRounds;
    for (const x of h.values()) x.top = !!(total && n === total && x.score > 0.5 * pts.win * (n - 1));
    return h;
  }
  // Preferencia absoluta: 'W', 'B' o null (diferencia fuera de ±1 o dos últimos iguales).
  function absolutePref(cols) {
    const d = cols.filter((c) => c === 'W').length - cols.filter((c) => c === 'B').length;
    if (d > 1) return 'B';
    if (d < -1) return 'W';
    const L = cols.length;
    if (L >= 2 && cols[L - 1] === cols[L - 2]) return cols[L - 1] === 'W' ? 'B' : 'W';
    return null;
  }
  function anyPref(cols) {
    if (!cols.length) return { pref: null, strong: false };
    const d = cols.filter((c) => c === 'W').length - cols.filter((c) => c === 'B').length;
    const abs = absolutePref(cols);
    if (abs) return { pref: abs, strong: true };
    if (d) return { pref: d > 0 ? 'B' : 'W', strong: true };
    return { pref: cols[cols.length - 1] === 'W' ? 'B' : 'W', strong: false };
  }

  function validatePairing(players, rounds, pairings, opts = {}) {
    const out = [];
    const add = (code, message, ids) => out.push({ code, message, ids });
    const known = new Map(players.map((p) => [p.id, p]));
    const h = history(players, rounds, opts);
    const seen = new Set();
    let pabs = 0;
    for (const m of pairings || []) {
      for (const id of [m.white, m.black]) {
        if (id == null) continue;
        if (!known.has(id)) { add('unknown', `Jugador desconocido: ${id}.`, [id]); continue; }
        if (seen.has(id)) add('duplicate', `${known.get(id).name || id} aparece dos veces en la ronda.`, [id]);
        seen.add(id);
        if (known.get(id).active === false) add('inactive', `${known.get(id).name || id} está retirado y no debe jugar.`, [id]);
      }
      if (m.black == null) {
        if (m.bye === 'pab') {
          pabs++;
          if (h.has(m.white) && h.get(m.white).noPab) add('C2', `${known.get(m.white).name || m.white} ya recibió un bye o puntos de victoria sin jugar.`, [m.white]);
        }
        continue;
      }
      if (m.white === m.black) { add('self', 'Un jugador emparejado consigo mismo.', [m.white]); continue; }
      const a = h.get(m.white), b = h.get(m.black);
      if (!a || !b) continue;
      if (a.met.has(m.black)) add('C1', `${known.get(m.white).name || m.white} y ${known.get(m.black).name || m.black} ya se enfrentaron.`, [m.white, m.black]);
      const pa = absolutePref(a.cols), pb = absolutePref(b.cols);
      if (!a.top && !b.top && pa && pa === pb) add('C3', `Ambos necesitan ${pa === 'W' ? 'blancas' : 'negras'}: ${known.get(m.white).name || m.white} y ${known.get(m.black).name || m.black}.`, [m.white, m.black]);
      // Excepción del holandés (C10/C11): topscorers y sus rivales en la última ronda.
      for (const [id, x, col] of [[m.white, a, 'W'], [m.black, b, 'B']]) {
        if (a.top || b.top) continue;
        const cols = x.cols.concat(col), L = cols.length;
        const d = cols.filter((c) => c === 'W').length - cols.filter((c) => c === 'B').length;
        if (Math.abs(d) > 2) add('colourDiff', `${known.get(id).name || id} quedaría con diferencia de color ${d > 0 ? '+' : ''}${d}.`, [id]);
        if (L >= 3 && cols[L - 1] === cols[L - 2] && cols[L - 2] === cols[L - 3]) add('colourRow', `${known.get(id).name || id} tendría el mismo color tres veces seguidas.`, [id]);
      }
    }
    for (const p of players) if (p.active !== false && !seen.has(p.id)) add('missing', `${p.name || p.id} no está en la ronda (ni emparejado ni con bye).`, [p.id]);
    const toPair = (pairings || []).reduce((s, m) => s + (m.black != null ? 2 : m.bye === 'pab' ? 1 : 0), 0);
    if (pabs > 1) add('pabCount', 'Hay más de un bye asignado por el emparejamiento.', []);
    if (pabs === 1 && toPair % 2 === 0) add('pabCount', 'Hay bye asignado con un número par de jugadores.', []);
    return out;
  }

  // Métricas de calidad de una ronda (independientes del emparejador).
  function qualityReport(players, rounds, pairings, opts = {}) {
    const h = history(players, rounds, opts);
    const r = { pairs: 0, prefMissed: 0, strongMissed: 0, maxColourDiff: 0, scoreDiffs: [] };
    for (const m of pairings) {
      if (m.black == null) continue;
      r.pairs++;
      for (const [id, col] of [[m.white, 'W'], [m.black, 'B']]) {
        const x = h.get(id), p = anyPref(x.cols);
        if (p.pref && p.pref !== col) { r.prefMissed++; if (p.strong) r.strongMissed++; }
        const cols = x.cols.concat(col);
        r.maxColourDiff = Math.max(r.maxColourDiff, Math.abs(cols.filter((c) => c === 'W').length - cols.filter((c) => c === 'B').length));
      }
      r.scoreDiffs.push(Math.abs(h.get(m.white).score - h.get(m.black).score));
    }
    r.scoreDiffs.sort((a, b) => b - a);
    return r;
  }

  const api = { validatePairing, qualityReport };
  if (isNode) module.exports = api;
  else root.TorneosValidate = api;
})(this);
