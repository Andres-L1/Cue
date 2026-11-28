// Torneos · motor: eliminatoria directa y doble eliminatoria. Lógica pura.
// Cuadro { type, size, matches: [{ id, part: 'W'|'L'|'GF', round, src: { a, b }, a, b, winner, loser }], champion }.
// Lado de un cruce: id de jugador, null (pendiente) o false (bye). src: { p: id } | { w: idCruce } | { l: idCruce } | { bye: true }.
// El motor solo exige un ganador por cruce: los desempates (rápidas, armagedón…) los decide el organizador.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const C = isNode ? require('./common.js') : root.TorneosCommon;
  const fail = C.fail;

  // Posiciones de siembra: 1 y 2 solo pueden cruzarse en la final; los primeros cabezas de serie reciben los byes.
  function seedOrder(size) {
    let s = [1];
    while (s.length < size) { const m = s.length * 2 + 1; s = s.flatMap((x) => [x, m - x]); }
    return s;
  }
  function seeded(players, seedBy) {
    C.checkPlayers(players);
    if (players.length < 2) fail('Un cuadro necesita al menos 2 jugadores.');
    if (seedBy && seedBy !== 'rating' && seedBy !== 'order') fail(`Siembra no válida: «${seedBy}».`);
    if (seedBy === 'order') return players.map((p) => p.id);
    const tpn = C.tpnMap(players);
    return players.map((p) => p.id).sort((a, b) => tpn.get(a) - tpn.get(b));
  }
  function firstRound(ids) {
    let size = 1;
    while (size < ids.length) size *= 2;
    const order = seedOrder(size);
    const slot = (k) => (k <= ids.length ? { p: ids[k - 1] } : { bye: true });
    const out = [];
    for (let i = 0; i < size; i += 2) out.push([slot(order[i]), slot(order[i + 1])]);
    return { size, pairs: out };
  }
  const mk = (id, part, round, a, b) => ({ id, part, round, src: { a, b }, a: null, b: null, winner: null, loser: null });

  function winnersBracket(ids) {
    const { size, pairs } = firstRound(ids);
    const matches = [];
    let prev = pairs.map(([a, b], i) => { const m = mk(`W1-${i + 1}`, 'W', 1, a, b); matches.push(m); return m; });
    for (let r = 2; prev.length > 1; r++) {
      const cur = [];
      for (let i = 0; i < prev.length; i += 2) { const m = mk(`W${r}-${i / 2 + 1}`, 'W', r, { w: prev[i].id }, { w: prev[i + 1].id }); matches.push(m); cur.push(m); }
      prev = cur;
    }
    return { size, matches, final: prev[0] };
  }

  function knockout(players, opts = {}) {
    const wb = winnersBracket(seeded(players, opts.seedBy));
    return resolve({ type: 'knockout', size: wb.size, final: wb.final.id, matches: wb.matches, champion: null });
  }

  // Doble eliminatoria: cuadro de perdedores con 2·(k−1) rondas y gran final (sin «reset»).
  function doubleKnockout(players, opts = {}) {
    const wb = winnersBracket(seeded(players, opts.seedBy));
    const matches = wb.matches.slice();
    const wRound = (r) => wb.matches.filter((m) => m.round === r);
    const k = Math.log2(wb.size);
    let lbChampion;
    if (k === 1) lbChampion = { l: wb.final.id };
    else {
      let prev = [];
      const w1 = wRound(1);
      for (let i = 0; i < w1.length; i += 2) { const m = mk(`L1-${i / 2 + 1}`, 'L', 1, { l: w1[i].id }, { l: w1[i + 1].id }); matches.push(m); prev.push(m); }
      for (let j = 1, r = 2; j < k; j++) {
        const losers = wRound(j + 1).slice().reverse(); // invertido para evitar repetir cruces pronto
        prev = prev.map((m, i) => { const x = mk(`L${r}-${i + 1}`, 'L', r, { w: m.id }, { l: losers[i].id }); matches.push(x); return x; });
        r++;
        if (prev.length > 1) {
          const cur = [];
          for (let i = 0; i < prev.length; i += 2) { const x = mk(`L${r}-${i / 2 + 1}`, 'L', r, { w: prev[i].id }, { w: prev[i + 1].id }); matches.push(x); cur.push(x); }
          prev = cur; r++;
        }
      }
      lbChampion = { w: prev[0].id };
    }
    const gf = mk('GF', 'GF', 1, { w: wb.final.id }, lbChampion);
    matches.push(gf);
    return resolve({ type: 'double-knockout', size: wb.size, final: 'GF', matches, champion: null });
  }

  // Rellena lados a partir de las fuentes y resuelve los byes. Devuelve el mismo objeto.
  function resolve(br) {
    const byId = new Map(br.matches.map((m) => [m.id, m]));
    const val = (ref) => {
      if (ref.bye) return false;
      if ('p' in ref) return ref.p;
      const m = byId.get(ref.w || ref.l);
      return ref.w ? m.winner : m.loser;
    };
    for (const m of br.matches) { m.a = null; m.b = null; if (!m.decided) { m.winner = null; m.loser = null; } }
    for (let changed = true; changed;) {
      changed = false;
      for (const m of br.matches) {
        for (const s of ['a', 'b']) if (m[s] === null) { const v = val(m.src[s]); if (v !== null) { m[s] = v; changed = true; } }
        if (m.a === null || m.b === null) continue;
        if (m.decided) {
          if (m.winner !== m.a && m.winner !== m.b) fail(`El cruce ${m.id} ya no tiene a ese ganador: cambia antes los resultados posteriores.`);
          if (m.loser !== (m.winner === m.a ? m.b : m.a)) { m.loser = m.winner === m.a ? m.b : m.a; changed = true; }
        } else if ((m.a === false || m.b === false) && m.winner === null) {
          m.winner = m.a === false ? m.b : m.a; m.loser = false; changed = true;
        }
      }
    }
    for (const m of br.matches) if (m.decided && (m.a === null || m.b === null)) fail(`El cruce ${m.id} tiene resultado pero le falta un jugador: deshaz antes los resultados posteriores.`);
    const f = byId.get(br.final);
    br.champion = f.winner || null;
    return br;
  }

  // Marca el ganador de un cruce (copia nueva del cuadro). winnerId = null deshace la decisión.
  function setWinner(bracket, matchId, winnerId) {
    const br = JSON.parse(JSON.stringify(bracket));
    const m = br.matches.find((x) => x.id === matchId);
    if (!m) fail(`No existe el cruce ${matchId}.`);
    if (winnerId == null) { delete m.decided; m.winner = null; m.loser = null; }
    else {
      if (m.a === null || m.b === null || m.a === false || m.b === false) fail(`El cruce ${matchId} aún no tiene a sus dos jugadores.`);
      if (winnerId !== m.a && winnerId !== m.b) fail(`El ganador debe ser uno de los dos jugadores del cruce ${matchId}.`);
      m.decided = true; m.winner = winnerId; m.loser = winnerId === m.a ? m.b : m.a;
    }
    return resolve(br);
  }

  const api = { knockout, doubleKnockout, setWinner, seedOrder };
  if (isNode) module.exports = api;
  else root.TorneosKnockout = api;
})(this);
