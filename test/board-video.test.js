// Tablero a vídeo: lógica del renderer y PGN/Lichess (src/shared/pgn.js).
const assert = require('assert');
// Tablero a vídeo: lógica pura del renderer.
const B = require('../src/tools/board-video/renderer/logic.js');
assert.strictEqual(B.gameIdFromLink('https://lichess.org/AbCdEfGh'), 'AbCdEfGh');
assert.strictEqual(B.gameIdFromLink('https://lichess.org/AbCdEfGh/black'), 'AbCdEfGh');
assert.strictEqual(B.gameIdFromLink('https://lichess.org/AbCdEfGhIjKl'), 'AbCdEfGh');
assert.strictEqual(B.gameIdFromLink('mira esto https://lichess.org/AbCdEfGh!'), 'AbCdEfGh');
assert.strictEqual(B.gameIdFromLink('hola'), null);
assert.strictEqual(B.gameIdFromLink(''), null);
assert.deepStrictEqual(B.clampRange(40, 3, 5), { startPly: 4, endPly: 10 });
for (const [a, b] of [[5, 3], ['x', 2], ['', ''], [0, 3], [30, 35]]) {
  assert.deepStrictEqual(B.clampRange(40, a, b), { startPly: 0, endPly: 40 }, `rango ${a}-${b}`);
}
assert.deepStrictEqual(B.clampRange(40, 3, 999), { startPly: 4, endPly: 40 });
const one = { startPly: 0, endPly: 1, perMove: 1.2, holdSec: 0.6, slideSec: 0.3, outroSec: 2 };
assert.ok(Math.abs(B.durationOf(one) - 3.8) < 1e-9);
assert.strictEqual(B.frameAt(0, one).phase, 'hold');
const f = B.frameAt(0.7, one);
assert.deepStrictEqual([f.phase, f.ply], ['moves', 1]);
assert.ok(Math.abs(f.progress - 1 / 3) < 0.01);
assert.deepStrictEqual(B.frameAt(B.durationOf(one), one), { phase: 'outro', ply: 1, progress: 1 });
const tramo = { ...one, startPly: 4, endPly: 5 }; // tramo de una sola jugada
assert.ok(B.durationOf(tramo) > 0);
assert.strictEqual(B.frameAt(0.7, tramo).ply, 5);

// Tablero a vídeo: PGN y descarga de Lichess (proceso principal).
const P = require('../src/shared/pgn.js');
const g = P.parsePgn('[White "Ana"]\n[Black "Luis"]\n[WhiteElo "1800"]\n[BlackElo "1750"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *');
assert.deepStrictEqual(g.moves.map((m) => [m.san, m.from, m.to]), [['e4', 'e2', 'e4'], ['e5', 'e7', 'e5'], ['Nf3', 'g1', 'f3'], ['Nc6', 'b8', 'c6']]);
assert.deepStrictEqual(g.headers, { white: 'Ana', black: 'Luis', whiteElo: '1800', blackElo: '1750', result: '*' });
assert.ok(g.startFen.startsWith('rnbqkbnr/pppppppp'));
assert.ok(g.moves[3].fen.startsWith('r1bqkbnr/pppp1ppp/2n5'));
assert.throws(() => P.parsePgn(''), /PGN/);
assert.throws(() => P.parsePgn('1. e4 e5 2. Ke4'), /PGN/);
(async () => {
  const fake = (r) => async (url, opts) => {
    assert.strictEqual(url, 'https://lichess.org/game/export/AbCdEfGh');
    assert.strictEqual(opts.headers['User-Agent'], 'chedex.app (Launcher)');
    if (r === 'red') throw new Error('ECONNRESET');
    return r;
  };
  await assert.rejects(P.fetchLichessPgn('AbCdEfGh', fake({ ok: false, status: 404 })), { message: 'Esa partida no existe o es privada.' });
  await assert.rejects(P.fetchLichessPgn('AbCdEfGh', fake('red')), { message: 'No se pudo conectar con Lichess.' });
  await assert.rejects(P.fetchLichessPgn('AbCdEfGh', fake({ ok: false, status: 500 })), /Lichess/);
  assert.strictEqual(await P.fetchLichessPgn('AbCdEfGh', fake({ ok: true, status: 200, text: async () => '1. e4 *' })), '1. e4 *');
  console.log('pgn OK');
})().catch((e) => { console.error(e); process.exit(1); });

// Estudios de Lichess: enlace de capítulo, comentarios y tiempos por jugada.
assert.deepStrictEqual(B.studyFromLink('https://lichess.org/study/AbCdEfGh/IjKlMnOp#12'), { studyId: 'AbCdEfGh', chapterId: 'IjKlMnOp' });
assert.deepStrictEqual(B.studyFromLink('https://lichess.org/study/AbCdEfGh'), { studyId: 'AbCdEfGh', chapterId: null });
assert.strictEqual(B.studyFromLink('https://lichess.org/AbCdEfGh'), null);
assert.strictEqual(B.gameIdFromLink('https://lichess.org/study/AbCdEfGh/IjKlMnOp'), null);
assert.strictEqual(B.readSec(''), 0);
assert.strictEqual(B.readSec('uno dos tres'), 2.5);
assert.strictEqual(B.readSec(Array(100).fill('a').join(' ')), 12);
const cm = P.parsePgn('[Event "x"]\n\n{ Intro del capítulo. } 1. e4 { Centro. [%cal Ge2e4] } e5 2. Nf3 *');
assert.strictEqual(cm.intro, 'Intro del capítulo.');
assert.deepStrictEqual(cm.moves.map((m) => m.comment), ['Centro.', '', '']);
// Lichess deja dos comentarios seguidos tras una jugada (texto + [%csl]): antes rompía la carga.
const two = P.parsePgn('[Event "x"]\n\n{ Intro. } 1. e4 { Texto largo. } { [%csl Ge4] } c6 *');
assert.strictEqual(two.intro, 'Intro.');
assert.strictEqual(two.moves[0].comment, 'Texto largo.');
const sc = { startPly: 0, endPly: 2, perMove: 1, holdSec: 0.5, slideSec: 0.3, outroSec: 1, durations: [4, 1] };
assert.strictEqual(B.durationOf(sc), 6.5);
assert.strictEqual(B.frameAt(3, sc).ply, 1); // aún en la jugada con comentario
assert.strictEqual(B.frameAt(4.6, sc).ply, 2);
(async () => {
  let seen;
  const ok = async (url) => { seen = url; return { ok: true, status: 200, text: async () => 'pgn' }; };
  assert.strictEqual(await P.fetchStudyPgn('AbCdEfGh', 'IjKlMnOp', ok), 'pgn');
  assert.ok(seen.startsWith('https://lichess.org/api/study/AbCdEfGh/IjKlMnOp.pgn?') && seen.includes('comments=true'));
  await assert.rejects(P.fetchStudyPgn('AbCdEfGh', 'IjKlMnOp', async () => ({ ok: false, status: 404 })), /estudio/);
  console.log('study OK');
})().catch((e) => { console.error(e); process.exit(1); });
