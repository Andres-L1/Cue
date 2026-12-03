// Seguimiento: parseo de Lichess, variaciones, lector del CRM, almacén, fetch con 429 y PDF (HTML). Sin Electron ni red.
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const S = require('../src/tools/seguimiento/lichess');
const { readCrmStudents } = require('../src/tools/seguimiento/crm-reader');
const { createStore, listPeople, parseBackup } = require('../src/tools/seguimiento/store');
const { chartSvg } = require('../src/tools/seguimiento/renderer/chart');
const docs = require('../src/tools/seguimiento/documents');

// Recorte de respuestas reales de lichess.org (cuenta pública Lance5500, 2026-11-29).
// rating-history: nombres de modalidad en camelCase («puzzle», no «Puzzles»); mes base 0.
const RH = [{"name":"blitz","points":[[2026,9,30,2539],[2026,10,2,2521],[2026,10,3,2562],[2026,10,4,2542],[2026,10,5,2542],[2026,10,8,2532],[2026,10,12,2558],[2026,10,18,2552],[2026,10,19,2553],[2026,10,22,2564],[2026,10,25,2565],[2026,10,26,2550]]},{"name":"rapid","points":[[2026,9,15,2538],[2026,9,16,2542],[2026,9,18,2549],[2026,9,19,2544],[2026,9,26,2551],[2026,10,2,2553],[2026,10,9,2545],[2026,10,25,2552]]},{"name":"classical","points":[[2015,11,25,2407],[2016,0,6,2462]]},{"name":"correspondence","points":[]},{"name":"puzzle","points":[[2019,6,13,2579],[2022,10,4,2401],[2023,5,21,2500],[2023,5,22,2525],[2024,0,12,2550],[2024,1,8,2514],[2024,1,13,2601],[2024,9,3,2596],[2025,11,4,2656],[2025,11,5,2608],[2025,11,7,2607],[2025,11,9,2669],[2025,11,13,2627],[2025,11,14,2702],[2026,0,4,2689],[2026,10,22,2775]]}];
const USER = {"id":"lance5500","username":"Lance5500","perfs":{"bullet":{"games":28062,"rating":2982,"rd":67,"prog":18},"blitz":{"games":18904,"rating":2550,"rd":46,"prog":-14},"rapid":{"games":639,"rating":2552,"rd":52,"prog":3},"classical":{"games":427,"rating":2472,"rd":63,"prog":8},"correspondence":{"games":0,"rating":1500,"rd":500,"prog":0,"prov":true},"puzzle":{"games":334,"rating":2775,"rd":92,"prog":0},"storm":{"runs":24,"score":81}}};
const TODAY = '2026-11-29';

// ---- parseRatingHistory ----
const h = S.parseRatingHistory(RH);
assert.deepStrictEqual(Object.keys(h).sort(), ['blitz', 'classical', 'puzzle', 'rapid'], 'solo modalidades conocidas y con puntos');
assert.deepStrictEqual(h.blitz[0], { date: '2026-10-30', rating: 2539 }, 'mes base 0 → octubre es 9');
assert.deepStrictEqual(h.classical[1], { date: '2016-01-06', rating: 2462 }, 'enero es 0');
assert.strictEqual(h.puzzle.length, 16);
assert.deepStrictEqual(S.parseRatingHistory([]), {}, 'historial vacío (respuesta real de una cuenta sin partidas)');
assert.deepStrictEqual(S.parseRatingHistory(null), {});
// Nombres antiguos («Puzzles», «Blitz») también valen; puntos dañados se omiten; desordenados se ordenan; mismo día → el último.
const legacy = S.parseRatingHistory([{ name: 'Puzzles', points: [[2026, 1, 3, 1500], ['x'], [2026, 0, 2, 1400], [2026, 1, 3, 1510], [2026, 13, 1, 9]] }, { name: 'Blitz', points: 'no' }]);
assert.deepStrictEqual(legacy, { puzzle: [{ date: '2026-01-02', rating: 1400 }, { date: '2026-02-03', rating: 1510 }] });

// ---- parseUser ----
const u = S.parseUser(USER);
assert.deepStrictEqual(u.perfs.rapid, { rating: 2552, games: 639, prov: false });
assert.deepStrictEqual(u.perfs.puzzle, { rating: 2775, games: 334, prov: false });
assert.ok(!('correspondence' in u.perfs) && !('storm' in u.perfs), 'solo las cinco modalidades');
assert.strictEqual(u.username, 'Lance5500');
assert.strictEqual(S.parseUser({ id: 'x', username: 'x', disabled: true }).closed, true, 'cuenta cerrada');
assert.deepStrictEqual(S.parseUser({ id: 'n', username: 'n', perfs: { blitz: { games: 0, rating: 1500, rd: 500, prov: true } } }).perfs, {}, 'sin partidas no hay ELO');
assert.throws(() => S.parseUser('<html>'), /Lichess no responde/);

// ---- variation (30/90 días con huecos) ----
assert.strictEqual(S.variation(h.blitz, 30, TODAY), 2550 - 2539, 'base: último punto en o antes del corte (30-oct)');
assert.strictEqual(S.variation(h.rapid, 30, TODAY), 2552 - 2551, 'hueco: base el 26-oct');
assert.strictEqual(S.variation(h.rapid, 90, TODAY), 2552 - 2538, 'sin puntos antes del corte → primer punto');
assert.strictEqual(S.variation(h.classical, 90, TODAY), 0, 'sin partidas en el periodo → 0');
assert.strictEqual(S.variation(h.puzzle, 30, TODAY), 2775 - 2689, 'hueco de 10 meses');
assert.strictEqual(S.variation(undefined, 30, TODAY), null, 'modalidad ausente → null');
assert.strictEqual(S.variation([], 30, TODAY), null);
assert.strictEqual(S.variation([{ date: '2026-11-20', rating: 1200 }], 30, TODAY), null, 'un solo punto reciente → sin variación');
assert.strictEqual(S.daysBetween('2026-11-01', TODAY), 28);
assert.deepStrictEqual(S.inRange(h.puzzle, 365, TODAY).map((p) => p.date), ['2025-12-04', '2025-12-05', '2025-12-07', '2025-12-09', '2025-12-13', '2025-12-14', '2026-01-04', '2026-11-22']);
assert.strictEqual(S.inRange(h.puzzle, 0, TODAY).length, 16, '0 = todo');
assert.deepStrictEqual(S.summary(h.puzzle, u.perfs.puzzle, 365, TODAY), { current: 2775, max: 2775, change: 2775 - 2596, prov: false, games: 334 }, 'variación desde el ELO que tenía al empezar el rango');
assert.deepStrictEqual(S.summary(undefined, undefined, 90, TODAY), { current: null, max: null, change: null, prov: false, games: 0 }, '«sin datos»');
assert.ok(S.validUser('Lance5500') && S.validUser('a_b-9') && !S.validUser('a') && !S.validUser('x/../y') && !S.validUser('é'.repeat(5)));

// ---- fetchLichess: de una en una, 429 con espera, errores en español ----
(async () => {
  const resp = (status, body, headers = {}) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => headers[k.toLowerCase()] || null }, json: async () => body });
  const run = async (script, user = 'Lance5500') => {
    const calls = [], waits = [];
    let busy = 0;
    const fetch = async (url, opts) => {
      assert.strictEqual(busy++, 0, 'nunca dos peticiones a la vez');
      calls.push(url); assert.strictEqual(opts.headers['User-Agent'], 'chedex.app (Launcher)'); assert.ok(opts.signal);
      await new Promise((r) => setTimeout(r, 2));
      busy--;
      const next = script.shift();
      if (next instanceof Error) throw next;
      return next;
    };
    try { return { r: await S.fetchLichess(user, { fetch, wait: async (ms) => { waits.push(ms); } }), calls, waits }; } catch (e) { return { e, calls, waits }; }
  };
  let x = await run([resp(200, USER), resp(200, RH)]);
  assert.deepStrictEqual(x.calls, ['https://lichess.org/api/user/Lance5500', 'https://lichess.org/api/user/Lance5500/rating-history']);
  assert.strictEqual(x.r.history.rapid.length, 8); assert.strictEqual(x.r.user.perfs.blitz.rating, 2550);
  x = await run([resp(404, { error: 'Not found' })]);
  assert.strictEqual(x.e.message, 'Ese usuario no existe en Lichess.'); assert.strictEqual(x.calls.length, 1);
  x = await run([resp(200, USER), resp(404, {})]);
  assert.ok(x.r && Object.keys(x.r.history).length === 0 && x.r.user.perfs.blitz, 'historial 404 con perfil válido → sin historial, no error');
  x = await run([resp(200, { id: 'x', username: 'x', disabled: true })]);
  assert.match(x.e.message, /cerrada/);
  x = await run([resp(429, {}), resp(200, USER), resp(429, {}, { 'retry-after': '3' }), resp(200, RH)]);
  assert.deepStrictEqual(x.waits, [60000, 3000], '429: espera un minuto (o Retry-After) y reintenta');
  assert.ok(x.r && x.calls.length === 4);
  x = await run([resp(429, {}), resp(429, {})]);
  assert.match(x.e.message, /demasiadas peticiones/);
  x = await run([new TypeError('fetch failed')]);
  assert.strictEqual(x.e.message, 'Lichess no responde. Comprueba la conexión a internet.');
  x = await run([resp(503, {})]);
  assert.match(x.e.message, /Lichess no responde/);
  x = await run([], 'mal/usuario');
  assert.match(x.e.message, /no es válido/); assert.strictEqual(x.calls.length, 0);

  // ---- crm-reader: solo lectura, activos, usuario validado ----
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seg-'));
  const crm = path.join(tmp, 'crm.json');
  const CRM = JSON.stringify({ version: 3, students: [
    { id: 'a', name: ' Ana Ruiz ', lichess: 'ana_r', email: 'SECRETO', notes: 'NOTA' },
    { id: 'b', name: 'Beto', lichess: 'no válido' },
    { id: 'c', name: 'Baja', lichess: 'baja1', active: false },
    { name: 'Sin id', lichess: 'x1' }, { id: 'd', name: '' }, null,
  ] });
  fs.writeFileSync(crm, CRM);
  assert.deepStrictEqual(readCrmStudents(crm), [{ id: 'a', name: 'Ana Ruiz', lichess: 'ana_r' }, { id: 'b', name: 'Beto', lichess: '' }]);
  assert.strictEqual(fs.readFileSync(crm, 'utf8'), CRM, 'no toca el archivo');
  assert.deepStrictEqual(readCrmStudents(path.join(tmp, 'falta.json')), [], 'sin CRM → lista vacía');
  fs.writeFileSync(path.join(tmp, 'roto.json'), '{roto');
  assert.deepStrictEqual(readCrmStudents(path.join(tmp, 'roto.json')), []);

  // ---- store: manuales, usuario para alumnos del CRM, caché atómica, archivo dañado ----
  let n = 0;
  const dir = path.join(tmp, 'seguimiento');
  let st = createStore(dir, { newId: () => 'id' + ++n });
  assert.deepStrictEqual(st.get().manual, []);
  const m = st.addManual({ name: '  Luis  ', lichess: 'luis_9' });
  assert.deepStrictEqual(m, { id: 'm:id1', name: 'Luis', lichess: 'luis_9' });
  assert.throws(() => st.addManual({ name: '', lichess: 'x9' }), /nombre/);
  assert.throws(() => st.addManual({ name: 'X', lichess: 'a b' }), /no es válido/);
  st.setLichess('crm:b', 'beto_7');
  st.setCache('crm:b', { username: 'beto_7', fetchedAt: '2026-11-20T10:00:00.000Z', history: h, user: u });
  st.setLichess('m:id1', 'https://lichess.org/@/luis_10');
  assert.strictEqual(st.get().manual[0].lichess, 'luis_10', 'acepta el enlace del perfil');
  const people = listPeople(readCrmStudents(crm), st.get());
  assert.deepStrictEqual(people.map((p) => [p.id, p.name, p.lichess, p.source, Boolean(p.cache)]),
    [['crm:a', 'Ana Ruiz', 'ana_r', 'crm', false], ['crm:b', 'Beto', 'beto_7', 'crm', true], ['m:id1', 'Luis', 'luis_10', 'manual', false]]);
  st.setLichess('crm:b', 'otro_1');
  assert.ok(!listPeople(readCrmStudents(crm), st.get())[1].cache, 'si cambia el usuario la caché antigua no se muestra');
  assert.throws(() => st.remove('crm:a'), /CRM/);
  st.remove('m:id1');
  assert.deepStrictEqual(st.get().manual, []);
  const file = path.join(dir, 'seguimiento.json');
  assert.deepStrictEqual(fs.readdirSync(dir), ['seguimiento.json'], 'sin temporales');
  st = createStore(dir);
  assert.strictEqual(st.get().lichess['crm:b'], 'otro_1', 'persistido');
  assert.ok(st.get().cache['crm:b'], 'la caché válida se conserva al cargar');
  // Caché con forma inválida: se descarta esa entrada; el resto del archivo sigue igual.
  const good = st.get().cache['crm:b'];
  const bad = { username: 'x1', fetchedAt: '2026-11-20T10:00:00.000Z' };
  fs.writeFileSync(file, JSON.stringify({ ...st.get(), cache: {
    'crm:b': good,
    'm:1': { ...bad, history: h },
    'm:2': { ...bad, history: { blitz: 'roto' }, user: u },
    'm:3': { ...bad, history: h, user: { perfs: { blitz: { rating: '1500', games: 3 } } } },
    'm:4': { ...bad, history: [], user: u },
    'm:5': null,
  } }));
  st = createStore(dir);
  assert.deepStrictEqual(Object.keys(st.get().cache), ['crm:b']);
  assert.strictEqual(st.get().lichess['crm:b'], 'otro_1');
  assert.strictEqual(st.warning(), '', 'no se aparta el archivo por una caché rota');
  fs.writeFileSync(file, '{dañado');
  st = createStore(dir, { now: () => new Date(2026, 10, 29, 9, 5, 7) });
  assert.deepStrictEqual(st.get().manual, []);
  assert.match(st.warning(), /apartado/);
  assert.ok(fs.existsSync(path.join(dir, 'seguimiento.corrupt-2026-11-29-090507.json')), 'el dañado se aparta sin borrarlo');

  // ---- gráfica y PDF (HTML puro) ----
  assert.match(chartSvg([], {}), /Sin datos/);
  const svg = chartSvg(S.inRange(h.blitz, 0, TODAY), { width: 600, height: 220 });
  assert.match(svg, /^<svg/); assert.match(svg, /<path/); assert.ok(!/NaN|undefined/.test(svg));
  assert.ok(!/NaN/.test(chartSvg([{ date: '2026-11-01', rating: 1500 }], {})), 'un solo punto no rompe la gráfica');
  assert.ok(!/<text[^>]*>[^<]*</.test(chartSvg(h.blitz, { mini: true })), 'la mini-gráfica no lleva rótulos');
  const html = docs.reportHtml({ name: 'Ana <b>', lichess: 'ana_r', cache: { username: 'ana_r', fetchedAt: '2026-11-28T10:00:00Z', history: h, user: u } }, { perf: 'blitz', range: 90, note: 'Muy constante <script>', today: TODAY });
  assert.ok(html.includes('Ana &lt;b&gt;') && html.includes('&lt;script&gt;') && !html.includes('<script>'), 'todo texto escapado');
  assert.ok(html.includes('<svg') && html.includes('Rápidas') && html.includes('Problemas') && /no mide por sí solo/.test(html));
  assert.ok(html.includes('2550') && html.includes('+11'), 'tabla con actual y variación');
  assert.throws(() => docs.reportHtml({ name: 'X', lichess: 'x1', cache: null }, { perf: 'blitz', range: 90, today: TODAY }), /Actualiza/);

  // ---- 1.7.0: alertas, media de clase, objetivos ----
  const P = (date, rating) => ({ date, rating });
  assert.strictEqual(S.lastActivity({ blitz: [P('2026-10-01', 1500), P('2026-11-01', 1510)], rapid: [P('2026-11-05', 1400)] }), '2026-11-05');
  assert.strictEqual(S.lastActivity({}), null); assert.strictEqual(S.lastActivity(undefined), null);
  const cacheOf = (history) => ({ username: 'x1', fetchedAt: '2026-11-28T10:00:00Z', history, user: { perfs: {} } });
  assert.deepStrictEqual(S.alerts(null, TODAY), []);
  assert.deepStrictEqual(S.alerts(cacheOf({}), TODAY), [], 'sin historial no hay alertas');
  assert.deepStrictEqual(S.alerts(cacheOf({ blitz: [P('2026-11-09', 1500)] }), TODAY), [], '20 días: aún no');
  assert.deepStrictEqual(S.alerts(cacheOf({ blitz: [P('2026-11-08', 1500)] }), TODAY), [{ kind: 'inactive', days: 21 }], '21 días: alerta');
  assert.deepStrictEqual(S.alerts(cacheOf({ blitz: [P('2026-10-20', 1500), P('2026-11-28', 1461)] }), TODAY), [], '−39: sin alerta');
  assert.deepStrictEqual(S.alerts(cacheOf({ blitz: [P('2026-10-20', 1500), P('2026-11-28', 1460)] }), TODAY), [{ kind: 'drop', perf: 'blitz', change: -40 }], '−40: alerta');
  assert.deepStrictEqual(S.alerts(cacheOf({ blitz: [P('2026-10-20', 1500), P('2026-11-01', 1450)], rapid: [P('2026-10-20', 1500), P('2026-11-02', 1420)] }), TODAY),
    [{ kind: 'drop', perf: 'rapid', change: -80 }, { kind: 'inactive', days: 27 }], 'solo la peor caída, y primero la caída');
  // Media: B empieza tarde (no cuenta hasta su primer punto); fechas = unión dentro del periodo.
  const hA = { blitz: [P('2026-08-01', 1000), P('2026-11-10', 1100)] }, hB = { blitz: [P('2026-11-05', 1301)] }, hC = { rapid: [P('2026-11-01', 900)] };
  assert.deepStrictEqual(S.average([hA, hB, hC], 'blitz', TODAY, 90), [P('2026-11-05', 1151), P('2026-11-10', 1201)]);
  assert.deepStrictEqual(S.average([hA, hB], 'blitz', TODAY, 0), [P('2026-08-01', 1000), P('2026-11-05', 1151), P('2026-11-10', 1201)]);
  assert.deepStrictEqual(S.average([hC], 'blitz', TODAY, 90), []); assert.deepStrictEqual(S.average([], 'blitz', TODAY, 90), []);
  const G = { perf: 'blitz', target: 1600, by: '2026-12-31', start: 1400, setAt: '2026-11-01' };
  assert.deepStrictEqual(S.goalProgress(G, 1500), { pct: 50, reached: false, left: 100 });
  assert.deepStrictEqual(S.goalProgress(G, 1300), { pct: 0, reached: false, left: 300 }, 'por debajo del inicio → 0 %');
  assert.deepStrictEqual(S.goalProgress(G, 1700), { pct: 100, reached: true, left: 0 });
  assert.deepStrictEqual(S.goalProgress({ ...G, start: null }, 1500), { pct: 0, reached: false, left: 100 });
  assert.deepStrictEqual(S.goalProgress(G, null), { pct: 0, reached: false, left: 1600 });
  assert.strictEqual(S.goalStatus(G, 1600, TODAY), 'reached');
  assert.strictEqual(S.goalStatus(G, 1500, TODAY), 'open');
  assert.strictEqual(S.goalStatus({ ...G, by: '2026-11-28' }, 1500, TODAY), 'overdue');
  assert.strictEqual(S.goalStatus({ ...G, by: TODAY }, 1500, TODAY), 'open', 'el mismo día aún no vence');

  // Store: objetivos.
  const gdir = path.join(tmp, 'goals');
  let gs = createStore(gdir, { now: () => new Date(2026, 10, 29, 12), newId: () => 'g1' });
  assert.deepStrictEqual(gs.get().goals, {});
  gs.addManual({ name: 'Eva', lichess: 'eva_1' });
  assert.deepStrictEqual(gs.setGoal('m:g1', { perf: 'blitz', target: '1600', by: '2026-12-31', start: 1400 }), { perf: 'blitz', target: 1600, by: '2026-12-31', start: 1400, setAt: TODAY });
  gs.setGoal('crm:a', { perf: 'rapid', target: 1500, by: TODAY, start: 'x' });
  assert.strictEqual(gs.get().goals['crm:a'].start, null, 'start no entero → null');
  assert.throws(() => gs.setGoal('m:nadie', { perf: 'blitz', target: 1600, by: '2026-12-31' }), /ya no existe/);
  assert.throws(() => gs.setGoal('m:g1', { perf: 'chess960', target: 1600, by: '2026-12-31' }), /modalidad/);
  assert.throws(() => gs.setGoal('m:g1', { perf: 'blitz', target: 99, by: '2026-12-31' }), /entre 100 y 3500/);
  assert.throws(() => gs.setGoal('m:g1', { perf: 'blitz', target: 1600.5, by: '2026-12-31' }), /entero/);
  assert.throws(() => gs.setGoal('m:g1', { perf: 'blitz', target: 1600, by: '2026-02-30' }), /no es válida/);
  assert.throws(() => gs.setGoal('m:g1', { perf: 'blitz', target: 1600, by: '2026-11-28' }), /anterior a hoy/);
  gs = createStore(gdir);
  assert.strictEqual(gs.get().goals['m:g1'].target, 1600, 'ida y vuelta');
  assert.deepStrictEqual(listPeople([{ id: 'a', name: 'Ana', lichess: '' }], gs.get()).map((p) => p.goal && p.goal.perf), ['rapid', 'blitz']);
  gs.clearGoal('crm:a');
  assert.ok(!('crm:a' in gs.get().goals));
  gs.remove('m:g1');
  assert.deepStrictEqual(gs.get().goals, {}, 'remove borra su objetivo');
  const gfile = path.join(gdir, 'seguimiento.json');
  fs.writeFileSync(gfile, JSON.stringify({ version: 1, manual: [], lichess: {}, cache: {} }));
  assert.deepStrictEqual(createStore(gdir).get().goals, {}, 'archivo viejo sin goals');
  assert.deepStrictEqual(listPeople([{ id: 'a', name: 'Ana', lichess: '' }], { manual: [], lichess: {}, cache: {} })[0].goal, null);
  fs.writeFileSync(gfile, JSON.stringify({ version: 1, manual: [], lichess: {}, cache: {}, goals: { 'crm:a': G, 'crm:b': { ...G, target: 5000 }, 'crm:c': { ...G, by: 'mañana' }, 'crm:d': null } }));
  gs = createStore(gdir);
  assert.deepStrictEqual(Object.keys(gs.get().goals), ['crm:a'], 'objetivos corruptos se descartan');
  assert.strictEqual(gs.warning(), '');
  fs.writeFileSync(gfile, JSON.stringify({ version: 1, goals: 'roto' }));
  assert.deepStrictEqual(createStore(gdir).get().goals, {});

  // Informe individual con objetivo, mejor modalidad y días con partidas.
  const ana = { name: 'Ana', lichess: 'ana_r', cache: { username: 'ana_r', fetchedAt: '2026-11-28T10:00:00Z', history: h, user: u }, goal: { ...G, target: 2600, start: 2500 } };
  let rh = docs.reportHtml(ana, { perf: 'blitz', range: 90, today: TODAY });
  assert.ok(rh.includes('Objetivo: llegar a <b>2600</b> en blitz antes del 31/12/2026') && rh.includes('width:50%') && rh.includes('En curso'), 'bloque de objetivo');
  assert.ok(rh.includes('Mejor modalidad del periodo: <b>Problemas</b> (<span class="up">+86</span>)'), 'mayor subida del periodo');
  assert.ok(rh.includes('Días con partidas') && rh.includes('Lichess no da el número exacto'));
  assert.ok(rh.includes(`<td class="num">${S.inRange(h.blitz, 90, TODAY).length}</td>`), 'días con partidas en blitz');
  rh = docs.reportHtml({ ...ana, goal: null, cache: { ...ana.cache, history: { blitz: [P('2026-11-01', 1500), P('2026-11-20', 1400)] } } }, { perf: 'blitz', range: 90, today: TODAY });
  assert.ok(!rh.includes('Mejor modalidad') && !rh.includes('<h2>Objetivo'), 'sin subidas ni objetivo → se omiten');

  // Informe de clase.
  const klass = [
    { id: 'm:2', name: 'Zoe <script>', cache: cacheOf({ blitz: [P('2026-10-20', 1500), P('2026-10-25', 1440)] }), goal: null },
    { id: 'm:1', name: 'Ana', cache: { ...ana.cache, user: u }, goal: ana.goal },
    { id: 'm:3', name: 'Sin <i>datos</i>', cache: null, goal: null },
  ];
  const ch = docs.classReportHtml(klass, { perf: 'blitz', range: 90, note: 'Nota <script>', today: TODAY });
  assert.ok(!ch.includes('<script>') && ch.includes('Zoe &lt;script&gt;') && ch.includes('Nota &lt;script&gt;') && ch.includes('Sin &lt;i&gt;datos&lt;/i&gt;'), 'clase: todo escapado');
  assert.ok(ch.indexOf('>Ana<') < ch.indexOf('Zoe'), 'ordenado por nombre');
  assert.ok(ch.includes('Alumnos con datos: <b>2</b> de 3') && ch.includes(`<b>${Math.round((2550 + 1440) / 2)}</b>`), 'resumen con ELO medio');
  assert.ok(ch.includes('Sin jugar 35 días') && !ch.includes('en 30 días ·') && ch.includes('50 % · 2600 blitz'), 'alertas y objetivo');
  assert.ok(ch.includes('25/10/2026') && ch.includes('Uso del profesor') && ch.includes('<svg'));
  assert.ok(docs.classReportHtml([{ name: 'Leo', cache: cacheOf({ blitz: [P('2026-10-20', 1500), P('2026-11-28', 1440)] }) }], { perf: 'blitz', range: 90, today: TODAY }).includes('−60 en 30 días · Blitz'), 'alerta de caída');
  assert.throws(() => docs.classReportHtml([klass[2]], { perf: 'blitz', range: 90, today: TODAY }), /Ningún alumno tiene datos/);
  assert.strictEqual(docs.buildClass(klass, { perf: 'blitz', range: 90, today: TODAY }).file, `chedex-informe-clase-${TODAY}.pdf`);

  // Gráfica: compare no cambia nada sin él; con él, trazo discontinuo extra en la misma escala.
  const strip = (s) => s.replace(/segfill\d+/g, 'segfill');
  const base = strip(chartSvg(h.blitz, { width: 600, height: 220 }));
  assert.strictEqual(strip(chartSvg(h.blitz, { width: 600, height: 220, compare: [] })), base);
  assert.strictEqual(strip(chartSvg(h.blitz, { width: 600, height: 220, compare: [{ points: [] }, null] })), base, 'series vacías se ignoran');
  const cs = chartSvg(h.blitz, { width: 600, height: 220, compare: [{ points: [P('2026-10-01', 2400)] }, { points: h.rapid, color: '"><script>' }] });
  assert.strictEqual((cs.match(/stroke-dasharray="6 5"/g) || []).length, 2, 'dos líneas extra');
  assert.ok(cs.includes('stroke="#7aa2f7"') && !cs.includes('<script>') && !/NaN/.test(cs), 'color por defecto y color no válido descartado');
  assert.ok(cs.includes('>1 oct 26<') && />24\d0</.test(cs), 'eje X y eje Y sobre todas las series');
  assert.ok(chartSvg(h.blitz, { theme: 'light', compare: [{ points: h.rapid }] }).includes('stroke="#3b6fd4"'));

  // ---- Modalidad virtual «General» ----
  assert.strictEqual(S.PERFS[0][0], 'general', 'General es la primera modalidad');
  assert.deepStrictEqual(S.parseRatingHistory([{ name: 'general', points: [[2026, 1, 3, 1500]] }, { name: 'General', points: [[2026, 1, 3, 1500]] }]), {}, 'un «general» externo se ignora');
  assert.deepStrictEqual(S.parseUser({ id: 'x', perfs: { general: { rating: 1500, games: 9 } } }).perfs, {}, 'perfs.general externo se ignora');
  assert.strictEqual(S.withGeneral(null), null); assert.strictEqual(S.withGeneral(undefined), null);
  // Una sola modalidad: General = esa modalidad.
  const one = S.withGeneral(cacheOf({ blitz: [P('2026-11-01', 1500), P('2026-11-10', 1520)] }));
  assert.deepStrictEqual(one.history.general, [P('2026-11-01', 1500), P('2026-11-10', 1520)]);
  assert.ok(!('general' in one.user.perfs), 'sin perfs no hay perfs.general');
  // Varias con inicio tardío; problemas no cuentan.
  const gIn = { username: 'x1', fetchedAt: '2026-11-28T10:00:00Z',
    history: { blitz: [P('2026-08-01', 1000), P('2026-11-10', 1100)], rapid: [P('2026-11-05', 1301)], puzzle: [P('2026-07-01', 2500)] },
    user: { perfs: { blitz: { rating: 1100, games: 50, prov: false }, rapid: { rating: 1301, games: 7, prov: true }, puzzle: { rating: 2500, games: 300, prov: false } } } };
  const gInCopy = JSON.parse(JSON.stringify(gIn));
  const gOut = S.withGeneral(gIn);
  assert.deepStrictEqual(gOut.history.general, [P('2026-08-01', 1000), P('2026-11-05', 1151), P('2026-11-10', 1201)], 'media del último ELO conocido; puzzle fuera');
  assert.deepStrictEqual(gOut.user.perfs.general, { rating: 1201, games: 57, prov: false }, 'media de actuales y suma de partidas, sin problemas');
  assert.deepStrictEqual(gIn, gInCopy, 'no muta la entrada');
  assert.strictEqual(gOut.history.blitz, gIn.history.blitz, 'el resto se conserva');
  // Sin datos (o solo problemas) → sin general.
  const onlyPuzzle = S.withGeneral(cacheOf({ puzzle: [P('2026-11-01', 2000)] }));
  assert.ok(!('general' in onlyPuzzle.history) && !('general' in onlyPuzzle.user.perfs), 'solo problemas → sin General');
  assert.deepStrictEqual(S.withGeneral(cacheOf({})).history, {});
  // Alertas: General no duplica la caída de una modalidad.
  assert.deepStrictEqual(S.alerts(S.withGeneral(cacheOf({ blitz: [P('2026-10-20', 1500), P('2026-11-28', 1460)] })), TODAY), [{ kind: 'drop', perf: 'blitz', change: -40 }]);
  // listPeople da la caché con General; el archivo no cambia.
  const wdir = path.join(tmp, 'general');
  const ws = createStore(wdir, { now: () => new Date(2026, 10, 29, 12), newId: () => 'w1' });
  ws.addManual({ name: 'Iván', lichess: 'ivan_1' });
  ws.setCache('m:w1', { username: 'ivan_1', fetchedAt: '2026-11-28T10:00:00Z', history: gIn.history, user: gIn.user });
  const before = fs.readFileSync(ws.file, 'utf8');
  const iv = listPeople([], ws.get())[0];
  assert.deepStrictEqual(iv.cache.user.perfs.general, { rating: 1201, games: 57, prov: false });
  assert.strictEqual(iv.cache.history.general.length, 3);
  assert.ok(!('general' in ws.get().cache['m:w1'].history), 'la caché en memoria no se toca');
  assert.strictEqual(fs.readFileSync(ws.file, 'utf8'), before, 'el archivo no se toca');
  // General memoizado por entrada de caché: misma respuesta sin recalcular; una descarga nueva lo recalcula.
  assert.strictEqual(listPeople([], ws.get())[0].cache, iv.cache, 'memoizado');
  // Varias cachés en una sola escritura (el refresco las agrupa).
  let k = 0;
  const mdir = path.join(tmp, 'varias');
  const ms = createStore(mdir, { newId: () => 'v' + ++k });
  ms.addManual({ name: 'Iván', lichess: 'ivan_1' }); ms.addManual({ name: 'Eva', lichess: 'eva_2' });
  let writes = 0;
  const realRename = fs.renameSync;
  fs.renameSync = (...a) => { writes++; return realRename(...a); };
  try {
    ms.setCaches({ 'm:v1': { username: 'ivan_1', fetchedAt: '2026-11-29T10:00:00Z', history: gIn.history, user: gIn.user }, 'm:v2': { username: 'eva_2', fetchedAt: '2026-11-29T10:00:01Z', history: gIn.history, user: gIn.user } });
  } finally { fs.renameSync = realRename; }
  assert.strictEqual(writes, 1, 'una sola escritura');
  const two = listPeople([], ms.get());
  assert.ok(two.every((p) => p.cache && p.cache.user.perfs.general), 'las dos con General');
  ms.setCache('m:v1', { ...ms.get().cache['m:v1'], fetchedAt: '2026-11-30T10:00:00Z' });
  const again = listPeople([], ms.get());
  assert.ok(again[0].cache !== two[0].cache && again[0].cache.fetchedAt === '2026-11-30T10:00:00Z' && again[1].cache === two[1].cache, 'solo se recalcula la descarga nueva');
  assert.deepStrictEqual(Object.keys(createStore(mdir).get().cache).sort(), ['m:v1', 'm:v2'], 'persistido');
  // Objetivo sobre General (start como lo calcula index.js desde person.cache).
  const gStart = S.summary(iv.cache.history.general, iv.cache.user.perfs.general, 0, TODAY).current;
  assert.strictEqual(gStart, 1201);
  assert.strictEqual(ws.setGoal('m:w1', { perf: 'general', target: 1400, by: '2026-12-31', start: gStart }).perf, 'general');
  assert.strictEqual(createStore(wdir).get().goals['m:w1'].perf, 'general', 'objetivo General persistido');
  // Informes con General.
  const ivRep = docs.reportHtml({ ...iv, goal: null }, { perf: 'general', range: 0, today: TODAY });
  assert.ok(ivRep.includes('<td>General</td>') && ivRep.includes('no incluye problemas') && ivRep.includes('ELO actual en general: <b>1201</b>'), 'PDF individual con General');
  assert.ok(!docs.reportHtml({ ...iv, goal: null }, { perf: 'blitz', range: 0, today: TODAY }).includes('no incluye problemas'), 'nota solo con General');
  const ivClass = docs.classReportHtml([iv], { perf: 'general', range: 0, today: TODAY });
  assert.ok(ivClass.includes('no incluye problemas') && ivClass.includes('<b>1201</b>') && !ivClass.includes('· General<'), 'PDF de clase con General, sin alerta duplicada');

  // ---- Progreso mensual ----
  const M = (month, end, change, active, partial = false) => ({ month, end, change, active, partial });
  const mh = [P('2025-11-10', 1500), P('2025-12-31', 1520), P('2026-01-15', 1510), P('2026-03-01', 1560), P('2026-03-20', 1550)];
  const mhCopy = JSON.stringify(mh);
  assert.deepStrictEqual(S.monthly(mh, '2026-03-05', 6), [
    M('2026-03', 1550, 40, true, true), // en curso: último punto (también después de today)
    M('2026-02', 1510, 0, false), // sin partidas: repite ELO, change 0, active false
    M('2026-01', 1510, -10, true), // cambio de año
    M('2025-12', 1520, 20, true), // fin de mes el 31
    M('2025-11', 1500, null, true), // primer mes: sin ELO del mes anterior
    M('2025-10', null, null, false), // antes del primer punto
  ]);
  assert.strictEqual(JSON.stringify(mh), mhCopy, 'monthly no muta');
  assert.deepStrictEqual(S.monthly([], '2026-11-30', 3), [M('2026-11', null, null, false, true), M('2026-10', null, null, false), M('2026-09', null, null, false)], 'historial vacío');
  assert.strictEqual(S.monthly(undefined, TODAY).length, 12, '12 meses por defecto');
  // today a fin de mes (febrero de 28 días) y punto ese mismo día; enero tiene 31.
  assert.deepStrictEqual(S.monthly([P('2026-01-31', 1400), P('2026-02-28', 1450)], '2026-02-28', 2), [M('2026-02', 1450, 50, true, true), M('2026-01', 1400, null, true)]);
  assert.deepStrictEqual(S.monthly([P('2026-12-31', 1400)], '2027-01-01', 2).map((r) => r.month), ['2027-01', '2026-12'], 'cambio de año en today');

  // PDF individual: sección mensual (6 meses con 3 meses de periodo; 12 con todo), antes del comentario.
  const mp = { name: 'Mía', lichess: 'mia_1', goal: null, cache: { username: 'mia_1', fetchedAt: '2026-11-28T10:00:00Z', history: { blitz: [P('2025-10-05', 1300), P('2026-09-10', 1400), P('2026-11-02', 1380)] }, user: { perfs: {} } } };
  let mr = docs.reportHtml(mp, { perf: 'blitz', range: 90, note: 'Bien <b>', today: TODAY });
  assert.ok(mr.includes('<h2>Progreso mensual · Blitz</h2>') && mr.indexOf('Progreso mensual') < mr.indexOf('Comentario del profesor'), 'sección mensual antes del comentario');
  assert.ok(mr.includes('nov 2026 <span class="tag cur">en curso</span>') && mr.includes('<span class="down">−20</span>') && mr.includes('sin partidas') && mr.includes('Bien &lt;b&gt;'), 'tabla mensual');
  assert.ok(mr.includes('jun 2026') && !mr.includes('may 2026'), '6 meses con periodo de 3 meses');
  mr = docs.reportHtml(mp, { perf: 'blitz', range: 0, today: TODAY });
  assert.ok(mr.includes('dic 2025') && !mr.includes('nov 2025<'), '12 meses con todo el historial');
  assert.ok(docs.reportHtml(mp, { perf: 'rapid', range: 90, today: TODAY }).includes('Todavía no hay partidas de rápidas.</p>'), 'sin datos mensuales');
  // PDF de clase: columna «Último mes» = octubre (último completo), no noviembre en curso.
  const mc = docs.classReportHtml([mp, { name: 'Leo', cache: cacheOf({ blitz: [P('2026-11-02', 1500)] }) }, { name: 'Sol', cache: cacheOf({ blitz: [P('2026-09-01', 1500), P('2026-10-20', 1530), P('2026-11-20', 1400)] }) }], { perf: 'blitz', range: 90, today: TODAY });
  assert.ok(mc.includes('<th class="num">Último mes</th>'), 'columna Último mes');
  const rowOf = (name) => mc.slice(mc.indexOf(`<td>${name}</td>`), mc.indexOf('</tr>', mc.indexOf(`<td>${name}</td>`)));
  assert.ok(rowOf('Sol').includes('<span class="up">+30</span>'), 'Último mes: mes completo (+30 de octubre; noviembre sería −130)');
  assert.ok(rowOf('Leo').includes('<td class="num">—</td>'), 'Último mes: — sin dato');
  assert.ok(rowOf('Mía').includes('sin partidas'), 'Último mes: sin partidas');

  // ---- copias: exporta sin caché, ida y vuelta, rechazo sin tocar datos, copia previa (máx. 7), campos desconocidos ----
  const bdir = path.join(tmp, 'copias');
  const bfile = path.join(bdir, 'seguimiento.json');
  let sec = 0;
  let bs = createStore(bdir, { now: () => new Date(2026, 11, 2, 10, 0, sec++), newId: () => 'e1' });
  bs.addManual({ name: 'Eva', lichess: 'eva_1' });
  bs.setLichess('crm:a', 'ana_r');
  bs.setGoal('m:e1', { perf: 'blitz', target: 1600, by: '2026-12-31', start: 1400 });
  bs.setCache('m:e1', cacheOf({ blitz: [P('2026-11-01', 1500)] }));
  fs.writeFileSync(bfile, JSON.stringify({ ...JSON.parse(fs.readFileSync(bfile, 'utf8')), extra: { a: 1 } }));
  bs.load();
  assert.deepStrictEqual(bs.get().extra, { a: 1 }, 'al cargar conserva los campos desconocidos');
  bs.setLichess('crm:a', 'ana_s');
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(bfile, 'utf8')).extra, { a: 1 }, 'y al guardar');
  const btext = bs.exportText();
  const bout = JSON.parse(btext);
  assert.ok(!('cache' in bout), 'sin caché');
  assert.strictEqual(bout.version, 1);
  assert.deepStrictEqual(bout.extra, { a: 1 });
  assert.strictEqual(btext, JSON.stringify(bout, null, 1), 'mismo formato que CRM');
  assert.deepStrictEqual(parseBackup(btext), { ...bout, cache: {} }, 'parseBackup: sin efectos, caché vacía');
  const bbefore = fs.readFileSync(bfile, 'utf8');
  for (const bad of ['{roto', '[]', JSON.stringify({ version: 2, manual: [] })]) {
    assert.throws(() => parseBackup(bad), /copia/);
    assert.throws(() => bs.importText(bad), /copia/);
  }
  assert.strictEqual(fs.readFileSync(bfile, 'utf8'), bbefore, 'inválida: no toca el archivo');
  assert.strictEqual(bs.get().manual.length, 1);
  assert.ok(!fs.existsSync(path.join(bdir, 'backups')), 'inválida: sin copia previa');
  bs.clearGoal('m:e1');
  const bback = bs.importText('\uFEFF' + btext);
  assert.strictEqual(bback.goals['m:e1'].target, 1600);
  assert.deepStrictEqual(bback.extra, { a: 1 });
  assert.deepStrictEqual(bback.cache, {}, 'la caché se vuelve a pedir');
  let bprev = fs.readdirSync(path.join(bdir, 'backups'));
  assert.strictEqual(bprev.length, 1);
  assert.match(bprev[0], /^previa-2026-12-02-\d{6}\.json$/);
  assert.ok(!('m:e1' in JSON.parse(fs.readFileSync(path.join(bdir, 'backups', bprev[0]), 'utf8')).goals), 'la previa es el estado anterior');
  assert.deepStrictEqual(createStore(bdir).get().goals, bback.goals, 'persistido');
  for (let i = 0; i < 8; i++) bs.importText(btext);
  assert.strictEqual(fs.readdirSync(path.join(bdir, 'backups')).length, 7, 'máximo 7');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('seguimiento: OK');
})().catch((e) => { console.error(e); process.exit(1); });
