// Torneos · motor: liga (todos contra todos) con tablas de Berger FIDE (C.05, anexo 1). Lógica pura.
(function (root) {
  const isNode = typeof module !== 'undefined' && module.exports;
  const C = isNode ? require('./common.js') : root.TorneosCommon;

  // Pares de una ronda r (1..n-1) para n par, números de Berger 1..n. [blancas, negras].
  // En la ronda r se cruzan i y j con i + j ≡ r + 1 (mod n−1); n juega con el i que cumple 2i ≡ r + 1.
  function bergerRound(n, r) {
    const m = n - 1, mod = (x) => ((x - 1) % m + m) % m + 1;
    const pairs = [];
    const fixed = [...Array(m).keys()].map((i) => i + 1).find((i) => mod(2 * i) === mod(r + 1));
    pairs.push(r % 2 === 1 ? [fixed, n] : [n, fixed]);
    // Mesa k + 1: fixed + k contra fixed − k (orden de mesas de la tabla FIDE).
    for (let k = 1; k < n / 2; k++) {
      const i = mod(fixed + k), j = mod(fixed - k);
      pairs.push(((j - i) % m + m) % m % 2 === 1 ? [i, j] : [j, i]); // blancas: (negras − blancas) mod (n−1) impar
    }
    return pairs;
  }

  // roundRobin(players, { double }) → [{ n, pairings }]. El orden de `players` es el número de Berger (sorteo previo).
  function roundRobin(players, opts = {}) {
    C.checkPlayers(players);
    if (players.length < 2) C.fail('Una liga necesita al menos 2 jugadores.');
    const list = players.slice();
    const n = list.length % 2 ? list.length + 1 : list.length;
    const at = (k) => (k <= list.length ? list[k - 1].id : null);
    const rounds = [];
    const cycles = opts.double ? 2 : 1;
    for (let c = 0; c < cycles; c++) {
      for (let r = 1; r < n; r++) {
        const pairings = [];
        let bye = null;
        for (const [w, b] of bergerRound(n, r)) {
          const [W, B] = c === 1 ? [b, w] : [w, b];
          if (at(W) == null || at(B) == null) { bye = at(W) == null ? at(B) : at(W); continue; }
          pairings.push({ board: pairings.length + 1, white: at(W), black: at(B), result: null });
        }
        if (bye != null) pairings.push({ board: pairings.length + 1, white: bye, black: null, result: null, bye: 'zero' });
        rounds.push({ n: rounds.length + 1, pairings });
      }
    }
    return rounds;
  }

  const api = { roundRobin, bergerRound };
  if (isNode) module.exports = api;
  else root.TorneosRoundRobin = api;
})(this);
