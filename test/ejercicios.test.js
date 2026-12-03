// Ejercicios: manifiesto, instalación del paquete, selección, problema → diagrama, historial y HTML de la ficha. Sin Electron ni red.
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const L = require('../src/tools/ejercicios/logic');
const P = require('../src/tools/ejercicios/pack');
const H = require('../src/tools/ejercicios/history');
const D = require('../src/tools/ejercicios/documents');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ejercicios-'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const FOOL = { id: 'fool1', fen: 'rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2', moves: 'g2g4 d8h4', rating: 600, themes: ['mate', 'mateIn1', 'opening'], popularity: 95 };
const MATE2 = { id: '00sHx', fen: 'q3k1nr/1pp1nQpp/3p4/1P2p3/4P3/B1PP1b2/B5PP/5K2 b k - 0 17', moves: 'e8d7 a2e6 d7d8 f7f8', rating: 1760, themes: ['mate', 'mateIn2', 'middlegame'], popularity: 92 };
const PROMO = { id: 'promo1', fen: '8/P7/8/8/8/8/k7/4K3 b - - 0 1', moves: 'a2b2 a7a8q', rating: 900, themes: ['promotion', 'endgame'], popularity: 90 };
function pack(lines) {
  const gz = zlib.gzipSync(Buffer.from(lines.join('\n') + '\n'));
  return { gz, manifest: { format: 1, date: '2026-12-01', count: lines.length, bytes: gz.length, sha256: sha(gz), source: { lastModified: 'x' } } };
}

// ---------- Manifiesto ----------
{
  const m = pack([JSON.stringify(FOOL)]).manifest;
  assert.deepStrictEqual(L.parseManifest(m), m);
  assert.throws(() => L.parseManifest({ ...m, format: 2 }), /actualiza el Launcher/);
  assert.throws(() => L.parseManifest({ ...m, sha256: 'abc' }), /no es válid/);
  assert.throws(() => L.parseManifest({ ...m, bytes: 0 }), /no es válid/);
  assert.throws(() => L.parseManifest(null), /no es válid/);
}

// ---------- Instalar / cargar (asíncrono) ----------
(async () => {
  const dir = tmp();
  assert.deepStrictEqual((await P.loadPack(dir)), [], 'sin base: lista vacía');
  assert.strictEqual(P.readMeta(dir), null);
  const a = pack([JSON.stringify(FOOL), '{roto', JSON.stringify({ id: 'x' }), JSON.stringify(MATE2)]);
  P.installPack({ dir, manifest: a.manifest, gzBuffer: a.gz });
  assert.deepStrictEqual((await P.loadPack(dir)).map((p) => p.id), ['fool1', '00sHx'], 'líneas rotas o incompletas se omiten');
  assert.strictEqual(P.readMeta(dir).date, '2026-12-01');

  // sha256 incorrecto: no se instala y la base anterior queda intacta.
  const b = pack([JSON.stringify(PROMO)]);
  assert.throws(() => P.installPack({ dir, manifest: { ...b.manifest, sha256: '0'.repeat(64), date: '2027-01-01' }, gzBuffer: b.gz }), /dañad/);
  assert.throws(() => P.installPack({ dir, manifest: { ...b.manifest, date: '2027-01-01' }, gzBuffer: b.gz.subarray(0, 10) }), /incomplet/);
  assert.deepStrictEqual((await P.loadPack(dir)).map((p) => p.id), ['fool1', '00sHx']);
  assert.strictEqual(P.readMeta(dir).date, '2026-12-01');
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['meta.json', 'puzzles.ndjson.gz'], 'sin temporales sueltos');

  // Base dañada en disco: no rompe, devuelve vacío.
  fs.writeFileSync(path.join(dir, 'puzzles.ndjson.gz'), 'no es gzip');
  assert.deepStrictEqual((await P.loadPack(dir)), []);
  fs.writeFileSync(path.join(dir, 'meta.json'), '{');
  assert.strictEqual(P.readMeta(dir), null);
  P.removePack(dir);
  assert.deepStrictEqual(fs.readdirSync(dir), []);

  // Base grande (varios trozos del stream, tildes partidas entre trozos) y tope de tamaño descomprimido.
  const many = Array.from({ length: 5000 }, (_, i) => JSON.stringify({ ...FOOL, id: 'ñ' + i, themes: ['mate', 'ñandú'] }));
  const big = pack(many);
  P.installPack({ dir, manifest: big.manifest, gzBuffer: big.gz });
  const loaded = await P.loadPack(dir);
  assert.deepStrictEqual([loaded.length, loaded[4999].id, loaded[123].themes[1]], [5000, 'ñ4999', 'ñandú']);
  assert.deepStrictEqual(await P.loadPack(dir, 10000), [], 'mayor que el tope: no se carga');
})().catch((e) => { console.error(e); process.exit(1); });

// ---------- Selección ----------
{
  let seed = 7;
  const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const list = Array.from({ length: 60 }, (_, i) => ({ id: 'p' + i, rating: 800 + i * 20, themes: [i % 2 ? 'fork' : 'pin'] }));
  const r = L.selectPuzzles(list, { themes: ['fork'], minRating: 1000, maxRating: 1600, count: 9, exclude: new Set(), rng });
  assert.strictEqual(r.picked.length, 9);
  assert.strictEqual(new Set(r.picked.map((p) => p.id)).size, 9, 'sin repetidos');
  assert.ok(r.picked.every((p) => p.themes.includes('fork') && p.rating >= 1000 && p.rating <= 1600));
  assert.strictEqual(r.shortage, 0);
  assert.strictEqual(r.available, 15);
  const ex = new Set(r.picked.map((p) => p.id));
  const r2 = L.selectPuzzles(list, { themes: ['fork'], minRating: 1000, maxRating: 1600, count: 9, exclude: ex, rng });
  assert.ok(r2.picked.every((p) => !ex.has(p.id)), 'respeta exclude');
  assert.strictEqual(r2.picked.length, 6);
  assert.strictEqual(r2.shortage, 3, 'menos candidatos que los pedidos');
  const none = L.selectPuzzles(list, { themes: ['mateIn3'], minRating: 0, maxRating: 4000, count: 6, exclude: new Set(), rng });
  assert.deepStrictEqual([none.picked.length, none.shortage], [0, 6]);
  assert.strictEqual(L.selectPuzzles(list, { themes: [], minRating: 0, maxRating: 4000, count: 6, rng }).picked.length, 6, 'sin temas = todos');
  const asc = (a) => a.every((p, i) => !i || a[i - 1].rating <= p.rating);
  assert.ok(asc(r.picked), 'ordenados de fácil a difícil');
  const mix = L.selectPuzzles(list, { themes: ['fork', 'pin'], minRating: 0, maxRating: 4000, count: 6, rng }).picked;
  assert.ok(asc(mix), 'ordenados con varios temas');
  assert.deepStrictEqual([mix.filter((p) => p.themes[0] === 'fork').length, mix.filter((p) => p.themes[0] === 'pin').length], [3, 3], 'reparto equilibrado entre temas');
}

// ---------- Problema → diagrama ----------
{
  const a = L.toDiagram(FOOL);
  assert.strictEqual(a.turn, 'b');
  assert.strictEqual(a.fen, 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2');
  assert.deepStrictEqual(a.solution, ['Qh4#']);
  const b = L.toDiagram(MATE2);
  assert.strictEqual(b.turn, 'w');
  assert.deepStrictEqual(b.solution, ['Be6+', 'Kd8', 'Qf8#']);
  assert.deepStrictEqual(L.toDiagram(PROMO).solution, ['a8=Q']);
  assert.throws(() => L.toDiagram({ ...FOOL, moves: 'g2g4 a1a8' }));
  assert.strictEqual(L.solutionText(b.fen, b.solution), '18. Ae6+ Rd8 19. Df8#');
  assert.strictEqual(L.solutionText(a.fen, a.solution), '2… Dh4#');
  assert.strictEqual(L.toSpanish('exd8=Q+'), 'exd8=D+');
  assert.strictEqual(L.toSpanish('O-O'), 'O-O');
  assert.ok(L.THEMES_ES.some((t) => t.id === 'mateIn1' && t.label === 'Mate en 1'));
  assert.strictEqual(L.LEVELS[0].max, 999);
}

// ---------- Historial ----------
{
  const dir = tmp();
  assert.deepStrictEqual(H.load(dir), []);
  H.add(dir, ['a', 'b']);
  H.add(dir, ['b', 'c']);
  assert.deepStrictEqual(H.load(dir), ['a', 'b', 'c']);
  H.add(dir, Array.from({ length: 2100 }, (_, i) => 'n' + i));
  const h = H.load(dir);
  assert.strictEqual(h.length, 2000);
  assert.strictEqual(h[h.length - 1], 'n2099', 'conserva los más recientes');
  fs.writeFileSync(path.join(dir, 'history.json'), '{roto');
  assert.deepStrictEqual(H.load(dir), []);
  H.clear(dir);
  assert.deepStrictEqual(H.load(dir), []);
}

// ---------- HTML de la ficha ----------
{
  const items = [FOOL, MATE2].map((p) => ({ ...p, ...L.toDiagram(p) }));
  const html = D.sheetHtml({ title: 'Mates <rápidos>', student: 'Lucía & Co', date: '2026-11-29', items, solutions: true });
  assert.ok(html.includes('Mates &lt;rápidos&gt;') && html.includes('Lucía &amp; Co'), 'texto escapado');
  assert.ok(html.includes('Juegan negras') && html.includes('Juegan blancas'));
  assert.ok(html.includes('Soluciones') && html.includes('Df8#'));
  assert.ok(!D.sheetHtml({ title: 'X', date: '2026-11-29', items, solutions: false }).includes('Soluciones'));
  const svgW = D.boardSvg('8/8/8/8/8/8/8/K7 w - - 0 1');
  assert.ok(/^<svg/.test(svgW) && svgW.includes('href="#wK"'));
  assert.ok(svgW.includes('x="0" y="315"'), 'blancas abajo: a1 en la esquina inferior izquierda');
  assert.ok(D.boardSvg('8/8/8/8/8/8/8/K7 b - - 0 1').includes('x="315" y="0"'), 'negras abajo: tablero girado');
}

console.log('ejercicios: OK');
