// Carnet: lógica pura (Leitner, racha, % por tema, selección de preguntas, evaluación). Sin DOM: sirve al renderer y a los tests.
(function (root) {
  const TH = 8;             // aciertos de 10 para dar un tema por dominado
  const LIM = 30 * 60000;   // simulacro: 30 min
  const SIM_N = 30, SIM_MAX_FAILS = 3;
  const IV = [1, 3, 7, 14]; // días hasta el próximo repaso según la caja Leitner 1-4

  const shuffle = (a, rnd = Math.random) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const emptyData = () => ({ best: {}, sims: [], wrong: [], box: {}, st: {}, streak: { d: -1, n: 0 } });
  // Día local (no UTC): la racha y los vencimientos cambian a medianoche del usuario.
  const dayOf = (d) => Math.floor((d - d.getTimezoneOffset() * 60000) / 864e5);
  const today = () => dayOf(new Date());
  const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const isPair = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite);

  // Acepta progreso V2 ({best,sims,wrong}) o V3; null si no tiene la forma esperada (archivo importado = no fiable).
  function norm(d, day = today()) {
    if (!isObj(d) || !isObj(d.best) || !Array.isArray(d.sims) || !Array.isArray(d.wrong)) return null;
    if (!Object.values(d.best).every(Number.isFinite) || !d.sims.every((x) => isObj(x) && Number.isFinite(x.s)) || !d.wrong.every(Number.isInteger)) return null;
    const box = isObj(d.box) ? d.box : Object.fromEntries(d.wrong.map((id) => [id, [1, day]]));
    const st = isObj(d.st) ? d.st : {};
    if (!Object.values(box).every(isPair) || !Object.values(st).every(isPair)) return null;
    const streak = isObj(d.streak) && Number.isFinite(d.streak.d) && Number.isFinite(d.streak.n) ? d.streak : { d: -1, n: 0 };
    return { best: d.best, sims: d.sims, wrong: d.wrong, box, st, streak };
  }

  // Aplica una respuesta (muta d): estadística del tema t, caja Leitner, lista de fallos y racha.
  function record(d, id, t, ok, day = today()) {
    const s = d.st[t] || [0, 0], b = d.box[id];
    d.st[t] = [s[0] + (ok ? 1 : 0), s[1] + 1];
    d.wrong = d.wrong.filter((x) => x !== id); if (!ok) d.wrong.push(id);
    if (!ok) d.box[id] = [1, day];
    else if (b && b[1] <= day) { const nb = Math.min(4, b[0] + 1); d.box[id] = [nb, day + IV[nb - 1]]; } // acertar antes de vencer no adelanta caja
    if (d.streak.d !== day) d.streak = { d: day, n: d.streak.d === day - 1 ? d.streak.n + 1 : 1 };
  }
  // Ids con repaso vencido (n = nº de preguntas del banco, para ignorar ids que ya no existen).
  const dueIds = (d, n, day = today()) => Object.keys(d.box).map(Number).filter((id) => id >= 0 && id < n && d.box[id][1] <= day);
  // Racha vigente: se mantiene si se practicó hoy o ayer.
  const streakNow = (d, day = today()) => (d.streak.d >= day - 1 ? d.streak.n : 0);
  const mastered = (d, t) => (d.best[t] || 0) >= TH;
  const pct = (d, t) => { const v = d.st[t]; return v && v[1] ? Math.round(v[0] / v[1] * 100) : null; };
  const topicIds = (QS, t) => QS.map((q, i) => (q.t === t ? i : -1)).filter((i) => i >= 0);

  // Elige count preguntas de ids al azar y baraja sus opciones (a = índice de la correcta tras barajar).
  const pickQuestions = (QS, ids, count, rnd = Math.random) => shuffle(ids, rnd).slice(0, count).map((id) => {
    const q = QS[id], ord = shuffle(q.o.map((_, k) => k), rnd);
    return { id, t: q.t, q: q.q, img: q.img, o: ord.map((k) => q.o[k]), a: ord.indexOf(q.a), e: q.e };
  });

  // Puntuación; sin contestar (null) cuenta como fallo. El simulacro aprueba con ≤3 fallos y sin agotar el tiempo.
  const score = (qs, ans) => qs.filter((q, i) => ans[i] === q.a).length;
  function evalSim(qs, ans, timeout = false) {
    const s = score(qs, ans), fails = qs.length - s;
    return { score: s, total: qs.length, fails, pass: fails <= SIM_MAX_FAILS && !timeout };
  }

  const api = { TH, LIM, SIM_N, SIM_MAX_FAILS, IV, shuffle, emptyData, dayOf, today, norm, record, dueIds, streakNow, mastered, pct, topicIds, pickQuestions, score, evalSim };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CarneLogic = api;
})(this);
