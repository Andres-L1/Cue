// Solo para tests: lee un TRF (formato FIDE de bbpPairings) y lo convierte al contrato del motor.
// Devuelve { players, rounds, totalRounds, nextByes } con ids = número inicial (TPN) del TRF.
function parseTrf(text) {
  const lines = text.split(/\r\n|\r|\n/);
  const players = [], rows = [];
  let totalRounds = null;
  for (const l of lines) {
    if (l.startsWith('XXR')) totalRounds = Number(l.slice(3).trim());
    if (!l.startsWith('001')) continue;
    const id = Number(l.slice(4, 8));
    const games = [];
    for (let at = 91; at + 8 <= l.length; at += 10) {
      const opp = Number(l.slice(at, at + 4).trim() || 0), col = l[at + 5], res = l[at + 7];
      games.push({ opp, col, res });
    }
    players.push({ id, name: l.slice(14, 47).trim(), rating: Number(l.slice(48, 52)) || null, active: true });
    rows.push({ id, games });
  }
  const played = Math.max(0, ...rows.map((r) => {
    let k = 0;
    r.games.forEach((g, i) => { if (g.opp > 0 || 'UF'.includes(g.res)) k = i + 1; });
    return k;
  }));
  const rounds = [];
  for (let i = 0; i < played; i++) {
    const pairings = [];
    for (const r of rows) {
      const g = r.games[i];
      if (!g) continue;
      if (g.opp > 0) {
        if (g.col !== 'w') continue;
        const res = { 1: '1-0', W: '1-0', 0: '0-1', L: '0-1', '=': '1/2-1/2', D: '1/2-1/2', '+': '+--', '-': '--+' }[g.res];
        pairings.push({ board: pairings.length + 1, white: r.id, black: g.opp, result: res });
      } else {
        const bye = { U: 'pab', F: 'full', H: 'half', Z: 'zero', '-': 'zero', ' ': 'zero' }[g.res];
        if (bye) pairings.push({ board: pairings.length + 1, white: r.id, black: null, result: null, bye });
      }
    }
    rounds.push({ n: i + 1, pairings });
  }
  const nextByes = {};
  for (const r of rows) {
    const g = r.games[played];
    if (g && g.opp === 0) nextByes[r.id] = { H: 'half', F: 'full', Z: 'zero', '-': 'zero' }[g.res] || 'zero';
  }
  return { players, rounds, totalRounds, nextByes };
}

// Salida esperada de bbpPairings: primera línea nº de parejas, luego "blanco negro" (negro 0 = PAB).
function parseExpected(text) {
  const lines = text.split(/\r\n|\r|\n/).filter((l) => l.trim());
  return lines.slice(1).map((l) => l.trim().split(/\s+/).map(Number));
}

module.exports = { parseTrf, parseExpected };
