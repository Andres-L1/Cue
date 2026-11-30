// Seguimiento: datos de Lichess. Funciones puras (también en la interfaz como window.SeguimientoLogic)
// y fetchLichess, que solo se usa en el proceso principal. Sin datos en logs.
(function (root) {
  // Modalidades que se siguen, en el orden de la interfaz. Las claves son las de Lichess (rating-history y perfs),
  // salvo 'general': modalidad virtual que calcula withGeneral (media de las de GENERAL_OF; problemas no, otra escala).
  const PERFS = [['general', 'General'], ['bullet', 'Bala'], ['blitz', 'Blitz'], ['rapid', 'Rápidas'], ['classical', 'Clásicas'], ['puzzle', 'Problemas']];
  const KNOWN = new Set(PERFS.map((p) => p[0]));
  const GENERAL_OF = ['bullet', 'blitz', 'rapid', 'classical'];
  const fromLichess = (k) => KNOWN.has(k) && k !== 'general'; // 'general' nunca viene de fuera
  const LABEL = Object.fromEntries(PERFS);
  const USER_RE = /^[A-Za-z0-9_-]{2,30}$/;
  const validUser = (s) => typeof s === 'string' && USER_RE.test(s);
  // «https://lichess.org/@/ana», «@ana» o «ana» → «ana».
  const cleanUser = (s) => String(s == null ? '' : s).trim().replace(/^https?:\/\/(www\.)?lichess\.org\/@\//i, '').replace(/^@/, '').replace(/\/+$/, '');

  const pad = (n) => String(n).padStart(2, '0');
  const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const todayISO = (d = new Date()) => isoOf(d);
  const utc = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
  const minusDays = (iso, n) => new Date(utc(iso) - n * 864e5).toISOString().slice(0, 10);

  // Lichess dio antes nombres como «Puzzles» o «Blitz»; hoy usa las claves de perfs («puzzle», «blitz»).
  const perfKey = (name) => { const k = String(name || ''); const c = k.charAt(0).toLowerCase() + k.slice(1); return c === 'puzzles' ? 'puzzle' : c; };

  // [{ name, points: [[año, mes0-11, día, elo], …] }] → { blitz: [{ date, rating }], … } (solo modalidades conocidas y con puntos).
  function parseRatingHistory(json) {
    const out = {};
    for (const s of Array.isArray(json) ? json : []) {
      const key = s && perfKey(s.name);
      if (!fromLichess(key) || !Array.isArray(s.points)) continue;
      const byDate = new Map();
      for (const p of s.points) {
        if (!Array.isArray(p) || p.length < 4 || !p.every(Number.isInteger)) continue;
        const [y, m, d, r] = p;
        const dt = new Date(Date.UTC(y, m, d));
        if (m < 0 || m > 11 || dt.getUTCDate() !== d || r < 0 || r > 4000) continue;
        byDate.set(dt.toISOString().slice(0, 10), r); // mismo día → el último
      }
      const pts = [...byDate].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, rating]) => ({ date, rating }));
      if (pts.length) out[key] = pts;
    }
    return out;
  }

  // Perfil → { username, closed, perfs: { blitz: { rating, games, prov } } } (solo modalidades con partidas).
  function parseUser(json) {
    if (!json || typeof json !== 'object' || Array.isArray(json)) throw new Error('Lichess no responde como se esperaba. Inténtalo más tarde.');
    const perfs = {};
    for (const [k, p] of Object.entries(json.perfs || {})) {
      if (!fromLichess(k) || !p || !Number.isInteger(p.rating) || !(p.games > 0)) continue;
      perfs[k] = { rating: p.rating, games: p.games, prov: Boolean(p.prov) };
    }
    return { username: String(json.username || json.id || ''), closed: Boolean(json.disabled || json.tosViolation), perfs };
  }

  const inRange = (points, days, today) => {
    if (!Array.isArray(points)) return [];
    if (!days) return points;
    const from = minusDays(today, days);
    return points.filter((p) => p.date >= from);
  };

  // Cambio de ELO en los últimos `days` días: último punto menos el ELO que tenía en la fecha de corte
  // (último punto en o antes del corte; si no hay, el primero del periodo). Sin datos suficientes → null.
  function variation(points, days, today) {
    if (!Array.isArray(points) || !points.length) return null;
    const last = points[points.length - 1];
    const from = days ? minusDays(today, days) : points[0].date;
    let base = null;
    for (const p of points) if (p.date <= from) base = p; else break;
    if (!base) base = points[0] === last ? null : points[0];
    return base ? last.rating - base.rating : null;
  }

  // Resumen de una modalidad para la interfaz y el informe. days = 0 → todo el historial.
  function summary(points, perf, days, today) {
    const pts = inRange(points, days, today);
    const current = perf ? perf.rating : points && points.length ? points[points.length - 1].rating : null;
    const max = pts.length ? Math.max(...pts.map((p) => p.rating)) : current;
    return { current, max: max == null ? null : Math.max(max, current || 0), change: variation(points, days, today), prov: Boolean(perf && perf.prov), games: perf ? perf.games : 0 };
  }

  // ---- Alertas, media de clase y objetivos ----
  const INACTIVE_DAYS = 21, DROP_POINTS = 40;

  // Fecha del último punto más reciente de cualquier modalidad, o null.
  function lastActivity(history) {
    let last = null;
    for (const pts of Object.values(history || {})) {
      const d = Array.isArray(pts) && pts.length ? pts[pts.length - 1].date : null;
      if (d && (!last || d > last)) last = d;
    }
    return last;
  }

  // [{ kind: 'drop', perf, change }, { kind: 'inactive', days }] (de la caída, solo la peor modalidad).
  function alerts(cache, today) {
    const last = cache && lastActivity(cache.history);
    if (!last) return [];
    const out = [];
    let worst = null;
    for (const [perf, pts] of Object.entries(cache.history)) {
      if (!fromLichess(perf)) continue; // 'general' repetiría la caída de una modalidad
      const change = variation(pts, 30, today);
      if (change != null && change <= -DROP_POINTS && (!worst || change < worst.change)) worst = { kind: 'drop', perf, change };
    }
    if (worst) out.push(worst);
    const days = daysBetween(last, today);
    if (days >= INACTIVE_DAYS) out.push({ kind: 'inactive', days });
    return out;
  }

  // Media de clase: para cada fecha del periodo, media del último ELO conocido de cada alumno (los que aún no tienen punto, fuera).
  function average(histories, perf, today, days) {
    const series = (Array.isArray(histories) ? histories : []).map((h) => h && KNOWN.has(perf) && h[perf]).filter((s) => Array.isArray(s) && s.length);
    const dates = [...new Set(series.flatMap((s) => inRange(s, days, today).map((p) => p.date)))].sort();
    return dates.map((date) => {
      let sum = 0, n = 0;
      for (const s of series) {
        let r = null;
        for (const p of s) if (p.date <= date) r = p.rating; else break;
        if (r != null) { sum += r; n++; }
      }
      return { date, rating: Math.round(sum / n) };
    });
  }

  // Copia de la caché con la modalidad 'general': historial = misma regla que average sobre las modalidades de GENERAL_OF;
  // perfs = media de los ELO actuales y suma de partidas. Sin caché → la misma; sin ninguna modalidad con datos → sin 'general'.
  function withGeneral(cache) {
    if (!cache || !cache.history || !cache.user || !cache.user.perfs) return cache || null;
    const series = GENERAL_OF.map((k) => cache.history[k]).filter((s) => Array.isArray(s) && s.length);
    const perfs = GENERAL_OF.map((k) => cache.user.perfs[k]).filter(Boolean);
    const history = { ...cache.history }, userPerfs = { ...cache.user.perfs };
    delete history.general; delete userPerfs.general;
    if (series.length) history.general = average(series.map((s) => ({ general: s })), 'general', null, 0);
    if (perfs.length) userPerfs.general = { rating: Math.round(perfs.reduce((a, p) => a + p.rating, 0) / perfs.length), games: perfs.reduce((a, p) => a + p.games, 0), prov: false };
    return { ...cache, history, user: { ...cache.user, perfs: userPerfs } };
  }

  // Progreso por meses naturales, del más reciente (mes de `today`, partial) al más antiguo. end = ELO a fin de mes
  // (último punto de ese mes o anterior; null si aún no hay); change = end − end del mes anterior (null si falta alguno);
  // active = hubo algún punto en el mes (un mes sin partidas repite el ELO y da change 0). Compara 'YYYY-MM', así que
  // la duración del mes y el cambio de año no importan. `points` ordenado por fecha, como lo guarda parseRatingHistory.
  function monthly(points, today, months = 12) {
    const pts = Array.isArray(points) ? points : [];
    let y = +today.slice(0, 4), m = +today.slice(5, 7);
    const keys = []; // de antiguo a reciente, con un mes extra al principio para el cambio del más antiguo
    for (let i = 0; i <= months; i++) { keys.unshift(`${y}-${pad(m)}`); if (--m === 0) { m = 12; y--; } }
    const ends = keys.map((key) => { let r = null; for (const p of pts) if (p.date.slice(0, 7) <= key) r = p.rating; else break; return r; });
    const out = [];
    for (let i = keys.length - 1; i >= 1; i--) {
      out.push({ month: keys[i], end: ends[i], change: ends[i] == null || ends[i - 1] == null ? null : ends[i] - ends[i - 1],
        active: pts.some((p) => p.date.slice(0, 7) === keys[i]), partial: i === keys.length - 1 });
    }
    return out;
  }

  function goalProgress(goal, current) {
    if (current == null) return { pct: 0, reached: false, left: goal.target };
    const start = goal.start == null ? current : goal.start;
    const pct = Math.round(Math.min(1, Math.max(0, (current - start) / Math.max(1, goal.target - start))) * 100);
    return { pct, reached: current >= goal.target, left: Math.max(0, goal.target - current) };
  }
  const goalStatus = (goal, current, today) => (current != null && current >= goal.target ? 'reached' : goal.by < today ? 'overdue' : 'open');

  // Dos peticiones de una en una (perfil y luego historial). Ante 429 espera Retry-After (o un minuto) y reintenta una vez.
  const UA = 'chedex.app (Launcher)';
  const NO_NET = 'Lichess no responde. Comprueba la conexión a internet.';
  async function fetchLichess(username, { fetch = root.fetch, wait = (ms) => new Promise((r) => setTimeout(r, ms)), base = 'https://lichess.org' } = {}) {
    const name = cleanUser(username);
    if (!validUser(name)) throw new Error('El usuario de Lichess no es válido.');
    async function get(url, empty404) {
      for (let attempt = 0; ; attempt++) {
        let r;
        try { r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) }); } catch { throw new Error(NO_NET); }
        if (r.status === 429) {
          if (attempt) throw new Error('Lichess ha recibido demasiadas peticiones. Espera un minuto y vuelve a intentarlo.');
          const s = Number(r.headers.get('retry-after'));
          await wait(Number.isFinite(s) && s > 0 && s <= 300 ? s * 1000 : 60000);
          continue;
        }
        if (r.status === 404 && empty404) return []; // el historial de algunas cuentas da 404 aunque el perfil exista
        if (r.status === 404) throw new Error('Ese usuario no existe en Lichess.');
        if (!r.ok) throw new Error(`${NO_NET} (código ${r.status})`);
        try { return await r.json(); } catch { throw new Error(NO_NET); }
      }
    }
    const path = `${base}/api/user/${encodeURIComponent(name)}`;
    const user = parseUser(await get(path));
    if (user.closed) throw new Error('Esa cuenta de Lichess está cerrada.');
    const history = parseRatingHistory(await get(path + '/rating-history', true));
    return { username: name, user, history };
  }

  const api = { PERFS, LABEL, validUser, cleanUser, todayISO, daysBetween, parseRatingHistory, parseUser, inRange, variation, summary, fetchLichess,
    INACTIVE_DAYS, DROP_POINTS, lastActivity, alerts, average, withGeneral, monthly, goalProgress, goalStatus };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SeguimientoLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
