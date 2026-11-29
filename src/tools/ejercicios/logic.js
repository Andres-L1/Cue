// Ejercicios: lógica pura (manifiesto del paquete, selección de problemas, problema → diagrama). Sin red ni Electron.
const { Chess } = require('chess.js');

// Temas de Lichess con etiqueta en español, agrupados para el formulario.
const THEMES_ES = [
  ['mateIn1', 'Mate en 1', 'Mates'], ['mateIn2', 'Mate en 2', 'Mates'], ['mateIn3', 'Mate en 3', 'Mates'],
  ['backRankMate', 'Mate del pasillo', 'Mates'], ['smotheredMate', 'Mate de la coz', 'Mates'],
  ['fork', 'Horquilla (ataque doble)', 'Táctica'], ['pin', 'Clavada', 'Táctica'], ['skewer', 'Enfilada', 'Táctica'],
  ['discoveredAttack', 'Ataque a la descubierta', 'Táctica'], ['doubleCheck', 'Jaque doble', 'Táctica'],
  ['hangingPiece', 'Pieza colgada', 'Táctica'], ['trappedPiece', 'Pieza atrapada', 'Táctica'],
  ['deflection', 'Desviación', 'Táctica'], ['attraction', 'Atracción', 'Táctica'], ['capturingDefender', 'Eliminar al defensor', 'Táctica'],
  ['interference', 'Interferencia', 'Táctica'], ['intermezzo', 'Jugada intermedia', 'Táctica'], ['xRayAttack', 'Rayos X', 'Táctica'],
  ['sacrifice', 'Sacrificio', 'Táctica'], ['quietMove', 'Jugada tranquila', 'Táctica'], ['defensiveMove', 'Jugada defensiva', 'Táctica'],
  ['promotion', 'Coronación', 'Táctica'], ['zugzwang', 'Zugzwang', 'Táctica'],
  ['opening', 'Apertura', 'Fase'], ['middlegame', 'Medio juego', 'Fase'], ['endgame', 'Final', 'Fase'],
  ['pawnEndgame', 'Final de peones', 'Fase'], ['rookEndgame', 'Final de torres', 'Fase'],
].map(([id, label, group]) => ({ id, label, group }));

const LEVELS = [
  { id: 'iniciacion', label: 'Iniciación', hint: 'menos de 1000', min: 0, max: 999 },
  { id: '1000', label: '1000–1400', hint: 'básico', min: 1000, max: 1399 },
  { id: '1400', label: '1400–1800', hint: 'intermedio', min: 1400, max: 1799 },
  { id: '1800', label: '1800–2200', hint: 'avanzado', min: 1800, max: 2199 },
  { id: '2200', label: 'Más de 2200', hint: 'experto', min: 2200, max: 4000 },
];
const COUNTS = [6, 9, 12, 18, 24];

function parseManifest(m) {
  const bad = () => { throw new Error('El manifiesto de la base de problemas no es válido.'); };
  if (!m || typeof m !== 'object') bad();
  if (m.format !== 1) { const e = new Error('Hay una base de problemas en un formato nuevo: actualiza el Launcher para usarla.'); e.code = 'formato'; throw e; }
  if (typeof m.date !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(m.date)) bad();
  if (!Number.isInteger(m.count) || m.count < 1 || !Number.isInteger(m.bytes) || m.bytes < 1) bad();
  if (typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) bad();
  return { format: 1, date: m.date, count: m.count, bytes: m.bytes, sha256: m.sha256, source: m.source && typeof m.source === 'object' ? m.source : {} };
}

// Selección aleatoria sin repetidos. themes vacío = cualquier tema.
function selectPuzzles(puzzles, { themes = [], minRating = 0, maxRating = 4000, count, exclude = new Set(), rng = Math.random }) {
  const want = new Set(themes), seen = new Set();
  const pool = puzzles.filter((p) => {
    if (seen.has(p.id) || exclude.has(p.id) || p.rating < minRating || p.rating > maxRating) return false;
    if (want.size && !p.themes.some((t) => want.has(t))) return false;
    seen.add(p.id);
    return true;
  });
  const n = Math.min(count, pool.length);
  for (let i = pool.length - 1; i > 0; i--) { // Fisher-Yates completo
    const j = Math.floor(rng() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  let picked = pool.slice(0, n);
  if (want.size > 1) { // reparto equilibrado: por turnos, un problema de cada tema elegido
    const buckets = new Map([...want].map((t) => [t, []]));
    for (const p of pool) buckets.get(p.themes.find((t) => want.has(t))).push(p);
    const lists = [...buckets.values()].filter((l) => l.length);
    picked = [];
    for (let k = 0; picked.length < n; k++) for (const l of lists) if (k < l.length && picked.length < n) picked.push(l[k]);
  }
  picked.sort((a, b) => a.rating - b.rating || (a.id < b.id ? -1 : 1)); // de más fácil a más difícil
  return { picked, shortage: count - n, available: pool.length };
}

// En Lichess la FEN es anterior a la primera jugada, que es del rival: el diagrama es la posición tras ella.
function toDiagram(p) {
  const c = new Chess(p.fen);
  const moves = String(p.moves).trim().split(/\s+/);
  const uci = (m) => c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }); // lanza si es ilegal
  uci(moves[0]);
  const fen = c.fen(), turn = c.turn();
  return { fen, turn, solution: moves.slice(1).map((m) => uci(m).san) };
}

const PIECE_ES = { K: 'R', Q: 'D', R: 'T', B: 'A', N: 'C' };
const toSpanish = (san) => san.replace(/[KQRBN]/g, (c) => PIECE_ES[c]);

// «18. Ae6+ Rd8 19. Df8#» / «2… Dh4#», con notación española.
function solutionText(fen, sans) {
  const parts = fen.split(' ');
  let n = Number(parts[5]) || 1, white = parts[1] === 'w';
  const out = [];
  sans.forEach((s, i) => {
    if (white) out.push(`${n}.`); else if (i === 0) out.push(`${n}…`);
    out.push(toSpanish(s));
    if (!white) n++;
    white = !white;
  });
  return out.join(' ');
}

module.exports = { THEMES_ES, LEVELS, COUNTS, parseManifest, selectPuzzles, toDiagram, toSpanish, solutionText };
