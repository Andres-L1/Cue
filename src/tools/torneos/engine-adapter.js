// Torneos: ÚNICO punto de contacto con el motor de emparejamientos (src/tools/torneos/engine/, módulo aparte).
// Traduce el torneo guardado a las llamadas del motor y normaliza lo que devuelve. Si cambian las firmas del motor,
// solo se toca este archivo. use(motor) permite inyectar otro motor (pruebas y harness).
//
// Expone (todas reciben el torneo normalizado por logic.js):
//   swissPair(t)               → { pairings: [{ board, white, black|null, bye? }], warnings: [texto] }  siguiente ronda del suizo
//   roundRobin(playing, { double }) → [[{ white, black|null }], …]       calendario completo de la liga
//   standings(t)               → [{ rank, id, name, rating, active, points, tiebreaks: { codigo: valor } }]  ya ordenada
//   seeds(t)                   → ids del cuadro por cabeza de serie (guardada en t.seeds o reconstruida de la ronda 1)
//   knockoutNext(t)            → emparejamientos de la siguiente ronda del cuadro, o null si ya hay campeón
//   bracket(t)                 → { rounds: [{ name, matches: [{ white, black, winner }] }], losers?: [...], podium: [ids] }
//                                (white/black: id, null = por decidir, false = pase directo)
let engine = null;

function load() {
  if (engine) return engine;
  try {
    engine = require('./engine/index.js');
  } catch (e) {
    if (e.code === 'MODULE_NOT_FOUND' && /engine[\\/]index/.test(e.message)) throw new Error('El motor de emparejamientos no está disponible en esta versión.');
    throw e;
  }
  return engine;
}
const bad = () => { throw new Error('El motor devolvió una respuesta inesperada.'); };
const pairingsOf = (r) => (Array.isArray(r) ? r : r && Array.isArray(r.pairings) ? r.pairings : bad());
// rating 0 = sin rating (el motor espera null y lo ordena al final).
const clean = (p, active) => ({ id: p.id, name: p.name, rating: p.rating || null, fideId: p.fideId || undefined, active });
const opts = (t) => ({ points: t.options.points, tiebreaks: t.options.tiebreaks, method: t.options.pairing, totalRounds: t.format === 'suizo' ? t.roundsPlan.total : undefined });
const allPlayers = (t) => t.players.map((p) => clean(p, p.active));

function standings(t) {
  // Con la ronda en juego, la clasificación se calcula con las rondas completas (el motor si no se niega).
  const rows = load().standings(allPlayers(t), t.rounds, { ...opts(t), ignorePending: true });
  const list = Array.isArray(rows) ? rows : rows && Array.isArray(rows.standings) ? rows.standings : bad();
  const byId = new Map(t.players.map((p) => [p.id, p]));
  return list.map((r, i) => {
    const id = r.id != null ? r.id : r.playerId != null ? r.playerId : r.player && r.player.id;
    const p = byId.get(id) || bad();
    const tb = {};
    for (const k of t.options.tiebreaks) {
      const v = r.tiebreaks && r.tiebreaks[k] != null ? r.tiebreaks[k] : r[k];
      tb[k] = typeof v === 'number' ? v : null;
    }
    return { rank: Number.isInteger(r.rank) ? r.rank : i + 1, id, name: p.name, rating: p.rating, active: p.active, points: Number(r.points != null ? r.points : r.score) || 0, tiebreaks: tb };
  });
}

// Eliminatoria y doble KO: el motor da un cuadro de cruces { matches: [{ id, part, round, a, b, winner, loser }] }
// (lado false = pase directo, null = por decidir). Se rehace desde la siembra y se le aplican los ganadores de las rondas jugadas.
const WIN = { '1-0': 'w', '+--': 'w', '0-1': 'b', '--+': 'b' };
const real = (x) => x != null && x !== false;
// Siembra del cuadro (ids por cabeza de serie). Se guarda en t.seeds al generar la ronda 1, para que editar
// un rating o un nombre después no rehaga el cuadro. Sin t.seeds (torneos anteriores) se reconstruye de la ronda 1.
function seeds(t) {
  const K = load();
  const ids = t.players.map((p) => p.id);
  if (Array.isArray(t.seeds) && t.seeds.length === ids.length && ids.every((id) => t.seeds.includes(id))) return t.seeds.slice();
  const tpn = K.tpnMap(allPlayers(t));
  const byRating = ids.slice().sort((a, b) => tpn.get(a) - tpn.get(b));
  const r1 = t.rounds[0];
  if (!r1) return byRating;
  // Ronda 1 = cruces W1 con dos jugadores, en orden de cuadro; blancas = cabeza de serie más alta del cruce.
  const games = r1.pairings.filter((p) => p.black != null);
  const n = ids.length;
  let size = 1;
  while (size < n) size *= 2;
  const order = K.seedOrder(size);
  const out = new Array(n);
  let g = 0;
  for (let i = 0; i < size; i += 2) {
    if (order[i + 1] > n) continue; // pase directo: el cabeza de serie no juega la ronda 1
    const p = games[g++];
    if (!p) return byRating;
    out[order[i] - 1] = p.white; out[order[i + 1] - 1] = p.black;
  }
  if (g !== games.length || new Set(out.filter(Boolean)).size !== g * 2 || !out.every((id) => id === undefined || ids.includes(id))) return byRating;
  // Los pases directos no dejan rastro en la ronda 1: se reparten por rating entre sus plazas.
  const rest = byRating.filter((id) => !out.includes(id));
  return Array.from(out, (id) => (id === undefined ? rest.shift() : id));
}
function ko(t) {
  const K = load();
  const byId = new Map(allPlayers(t).map((p) => [p.id, p]));
  let br = (t.format === 'doble-ko' ? K.doubleKnockout : K.knockout)(seeds(t).map((id) => byId.get(id)), { seedBy: 'order' });
  if (!br || !Array.isArray(br.matches)) bad();
  for (const r of t.rounds) for (const p of r.pairings) {
    const side = WIN[p.result];
    if (!side || p.black == null) continue;
    const m = br.matches.find((x) => x.winner == null && real(x.a) && real(x.b) && [x.a, x.b].includes(p.white) && [x.a, x.b].includes(p.black)) || bad();
    br = K.setWinner(br, m.id, side === 'w' ? p.white : p.black);
  }
  return br;
}
const STAGE = { 1: 'Final', 2: 'Semifinales', 4: 'Cuartos de final', 8: 'Octavos de final' };
function columns(br, part) {
  const ms = br.matches.filter((m) => m.part === part);
  const last = Math.max(0, ...ms.map((m) => m.round));
  const out = [];
  for (let r = 1; r <= last; r++) {
    const list = ms.filter((m) => m.round === r);
    const name = part === 'L' ? `Repesca ${r}` : part === 'GF' ? 'Gran final' : br.type === 'double-knockout' && list.length === 1 ? 'Final de ganadores' : STAGE[list.length] || `Ronda ${r}`;
    out.push({ name, matches: list.map((m) => ({ white: m.a, black: m.b, winner: real(m.winner) ? m.winner : null })) });
  }
  return out;
}
function podiumOf(br) {
  if (!br.champion) return [];
  const fin = br.matches.find((m) => m.id === br.final);
  // Tercero: en doble KO, quien pierde la final de repesca; en KO directo no hay partida por el 3.º,
  // shortcut: se toma al semifinalista que cayó ante el campeón; si se juega 3.º/4.º puesto habrá que registrarlo aparte.
  const third = br.type === 'double-knockout'
    ? br.matches.filter((m) => m.part === 'L').pop()
    : br.matches.find((m) => m.part === 'W' && m.round === fin.round - 1 && m.winner === br.champion);
  return [br.champion, fin.loser, third && real(third.loser) ? third.loser : null].filter(real);
}

module.exports = {
  use: (e) => { engine = e; },
  // Incluye los descansos solicitados de la ronda (byeRounds del jugador → bye 'half').
  swissPair: (t) => {
    const r = load().swissPair(t.players.map((p) => ({ ...clean(p, p.active), byeRounds: p.byeRounds })), t.rounds, opts(t));
    return { pairings: pairingsOf(r), warnings: r && Array.isArray(r.warnings) ? r.warnings : [] };
  },
  roundRobin: (playing, o) => {
    const r = load().roundRobin(playing.map((p) => clean(p, true)), o);
    return (Array.isArray(r) ? r : r && Array.isArray(r.rounds) ? r.rounds : bad()).map((x) => pairingsOf(x).map((p) => ({ white: p.white, black: p.black == null ? null : p.black })));
  },
  standings,
  seeds,
  // Cruces con sus dos jugadores y sin ganador; null si ya hay campeón. Blancas: el lado alto del cuadro.
  knockoutNext: (t) => {
    const br = ko(t);
    if (br.champion) return null;
    const list = br.matches.filter((m) => m.winner == null && real(m.a) && real(m.b));
    return list.length ? list.map((m) => ({ white: m.a, black: m.b })) : bad();
  },
  bracket: (t) => {
    const br = ko(t);
    return { rounds: [...columns(br, 'W'), ...columns(br, 'GF')], losers: br.type === 'double-knockout' ? columns(br, 'L') : null, podium: podiumOf(br) };
  },
};
