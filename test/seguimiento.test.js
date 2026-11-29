// Seguimiento: parseo de Lichess, variaciones, lector del CRM, almacén, fetch con 429 y PDF (HTML). Sin Electron ni red.
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const S = require('../src/tools/seguimiento/lichess');
const { readCrmStudents } = require('../src/tools/seguimiento/crm-reader');
const { createStore, listPeople } = require('../src/tools/seguimiento/store');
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

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('seguimiento: OK');
})().catch((e) => { console.error(e); process.exit(1); });
