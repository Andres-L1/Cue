// Torneos: operaciones del torneo, lista pegada y almacén (carpeta temporal). Sin Electron.
// El motor real se prueba en sus propios tests: aquí se usa un doble mínimo (pares por orden, puntos simples)
// para comprobar solo la lógica de la herramienta.
const assert = require('assert');
const os = require('os'), fs = require('fs'), path = require('path');
const L = require('../src/tools/torneos/logic');
const { createStore } = require('../src/tools/torneos/store');
const E = require('../src/tools/torneos/engine-adapter');

const stub = {
  swissPair: (players, rounds) => {
    const n = rounds.length + 1;
    const asked = (p) => (p.byeRounds || []).includes(n);
    const on = players.filter((p) => p.active && !asked(p));
    const out = [];
    for (let i = 0; i + 1 < on.length; i += 2) out.push({ board: i / 2 + 1, white: on[i].id, black: on[i + 1].id });
    if (on.length % 2) out.push({ white: on[on.length - 1].id, black: null, bye: 'pab' });
    for (const p of players) if (p.active && asked(p)) out.push({ white: p.id, black: null, bye: 'half' });
    return { n, pairings: out, warnings: [] };
  },
  standings: (players, rounds, opts) => {
    const pts = new Map(players.map((p) => [p.id, 0]));
    const BYE = { pab: opts.points.bye, half: opts.points.draw, zero: 0, full: opts.points.win };
    for (const r of rounds) for (const p of r.pairings) {
      if (p.black == null) { pts.set(p.white, pts.get(p.white) + (BYE[p.bye] || 0)); continue; }
      if (!p.result) continue;
      const w = { '1-0': 1, '+--': 1, '0-1': 0, '--+': 0, '1/2-1/2': 0.5, '-/-': 0 }[p.result];
      pts.set(p.white, pts.get(p.white) + w); pts.set(p.black, pts.get(p.black) + (p.result === '-/-' ? 0 : 1 - w));
    }
    return players.map((p) => ({ playerId: p.id, score: pts.get(p.id), wins: 0 })).sort((a, b) => b.score - a.score);
  },
  roundRobin: (players) => [[{ white: players[0].id, black: players[1].id }, ...(players[2] ? [{ white: players[2].id, black: null }] : [])],
    [{ white: players[1].id, black: players[2] ? players[2].id : null }, { white: players[0].id, black: null }]],
  knockout: () => ({ next: null, bracket: [], podium: [] }),
};
E.use(stub);

let n = 0;
const ctx = (extra) => ({ today: '2026-11-28', newId: () => 'id' + ++n, engine: E, ...extra });
const apply = (d, m) => L.applyMutation(d, m, ctx());
const err = (fn, re, code) => assert.throws(fn, (e) => re.test(e.message) && (!code || e.code === code), String(re));

// ---------- Crear y validar ----------
let d = L.empty();
let r = apply(d, { op: 'create', item: { name: '  Abierto de Navidad ', format: 'suizo', pace: { preset: 'blitz' }, roundsPlan: { total: 3 }, when: { date: '2026-12-20', time: '17:00', place: 'Club Ñandú' } } });
d = r.data;
const T = r.id;
let t = d.tournaments[0];
assert.deepStrictEqual([t.name, t.status, t.pace.minutes, t.pace.increment, t.roundsPlan.minutesEach, t.options.tiebreaks[0], t.options.points.bye],
  ['Abierto de Navidad', 'borrador', 3, 2, L.estimateMinutes(3, 2), 'buchholzCut1', 1]);
assert.strictEqual(L.estimateMinutes(3, 2), 20);
assert.strictEqual(L.estimateMinutes(90, 30), 230);
err(() => apply(d, { op: 'create', item: { name: '', format: 'suizo' } }), /Falta el nombre/);
err(() => apply(d, { op: 'create', item: { name: 'X', format: 'otro' } }), /formato/);
err(() => apply(d, { op: 'create', item: { name: 'X', format: 'suizo', when: { link: 'javascript:alert(1)' } } }), /enlace/);
err(() => apply(d, { op: 'create', item: { name: 'X', format: 'suizo', options: { points: { win: 3, draw: 0.3 } } } }), /medios puntos/);
err(() => apply(d, { op: 'create', item: { name: 'X', format: 'suizo', options: { tiebreaks: ['nada'] } } }), /desempate/);
err(() => apply(d, { op: 'nada', id: T }), /Operación/);
err(() => apply(d, { op: 'update', id: 'no', item: {} }), /ya no existe/);

// ---------- Lista pegada: acentos, separadores, cabecera, duplicados ----------
const parsed = L.parsePlayers('﻿Nombre;Rating;FIDE\r\nJosé Pérez;1850;2201234\r\nLucía Muñoz, 1720\r\n\r\nÁlvaro Ñúñez\t1600\nPérez, Ana; 1500\nIñaki Goñi 1910\nsolo-nombre\nMal Rating;9999\n' + 'x'.repeat(81));
assert.deepStrictEqual(parsed.players.map((p) => [p.name, p.rating, p.fideId]), [
  ['José Pérez', '1850', '2201234'], ['Lucía Muñoz', '1720', ''], ['Álvaro Ñúñez', '1600', ''], ['Pérez, Ana', '1500', ''], ['Iñaki Goñi', '1910', ''], ['solo-nombre', '', ''],
]);
assert.deepStrictEqual(parsed.errors.map((e) => e.line), [9, 10]);
assert.ok(/rating/i.test(parsed.errors[0].reason));

r = apply(d, { op: 'importPlayers', id: T, text: 'José Pérez;1850\nLucía Muñoz;1720\njose  perez;1700\nÁlvaro Ñúñez;1600\nSofía García;1550\nHugo Ruiz;1500\nNoemí Sáez;1450\nÓscar Íñiguez;1400\nMaría Ángeles Ortiz;1300' });
d = r.data; t = d.tournaments[0];
assert.strictEqual(r.added, 8);
assert.deepStrictEqual(r.skipped, [{ name: 'jose perez', reason: 'repetido' }]);
assert.strictEqual(t.players[0].name, 'José Pérez');
err(() => apply(d, { op: 'addPlayer', id: T, item: { name: 'LUCIA MUNOZ' } }), /Ya hay un jugador/);
err(() => apply(d, { op: 'importPlayers', id: T, text: '\n\n' }), /vacía/);
// Plazas: con capacidad 9 solo entra uno.
let cap = apply(d, { op: 'update', id: T, item: { capacity: 9 } }).data;
r = apply(cap, { op: 'importPlayers', id: T, text: 'Uno Nuevo\nDos Nuevo' });
assert.deepStrictEqual([r.added, r.skipped[0].reason], [1, 'sin plaza']);
// Editar sin duplicar.
const ids = t.players.map((p) => p.id);
err(() => apply(d, { op: 'editPlayer', id: T, playerId: ids[1], item: { name: 'josé pérez' } }), /Ya hay/);
d = apply(d, { op: 'editPlayer', id: T, playerId: ids[1], item: { rating: '1725', fideId: '12345' } }).data;
assert.deepStrictEqual([d.tournaments[0].players[1].rating, d.tournaments[0].players[1].fideId], [1725, '12345']);

// ---------- Rondas: descanso solicitado, retirada, aviso de pendientes, deshacer ----------
d = apply(d, { op: 'toggleBye', id: T, playerId: ids[7], round: 1 }).data;
d = apply(d, { op: 'setActive', id: T, playerId: ids[6], active: false }).data;
r = apply(d, { op: 'generateRound', id: T });
d = r.data; t = d.tournaments[0];
assert.strictEqual(r.round, 1);
assert.strictEqual(t.status, 'en curso');
const r1 = t.rounds[0].pairings;
// 6 jugando (3 mesas), descanso solicitado (½) al final; el retirado no aparece.
assert.deepStrictEqual(r1.map((p) => p.board), [1, 2, 3, null]);
assert.deepStrictEqual([r1[3].white, r1[3].result, r1[3].bye], [ids[7], null, 'half']);
assert.ok(!r1.some((p) => p.white === ids[6] || p.black === ids[6]));
err(() => apply(d, { op: 'generateRound', id: T }), /Faltan 3 resultados de la ronda 1/, 'pendientes');
err(() => apply(d, { op: 'close', id: T }), /Faltan 3/, 'pendientes');
err(() => apply(d, { op: 'toggleBye', id: T, playerId: ids[0], round: 1 }), /ya está generada/);
err(() => apply(d, { op: 'removePlayer', id: T, playerId: ids[0] }), /retíralo/);
err(() => apply(d, { op: 'setResult', id: T, round: 1, board: 9, result: '1-0' }), /mesa no existe/);
err(() => apply(d, { op: 'setResult', id: T, round: 1, board: 1, result: '2-0' }), /no válido/);
err(() => apply(d, { op: 'update', id: T, item: { format: 'liga' } }), /no se puede cambiar el formato/);
for (const [b, res] of [[1, '1-0'], [2, '1/2-1/2'], [3, '--+']]) d = apply(d, { op: 'setResult', id: T, round: 1, board: b, result: res }).data;
assert.strictEqual(L.pending(d.tournaments[0]), 0);
// Borrar un resultado vuelve a dejarlo pendiente.
assert.strictEqual(L.pending(apply(d, { op: 'setResult', id: T, round: 1, board: 2, result: null }).data.tournaments[0]), 1);

let v = L.view(d.tournaments[0], E);
assert.strictEqual(v.error, '');
assert.deepStrictEqual(v.standings.slice(0, 2).map((s) => [s.rank, s.points]), [[1, 1], [2, 1]]);
assert.ok(v.standings.every((s) => 'buchholzCut1' in s.tiebreaks && s.name));
assert.strictEqual(v.podium.length, 3);

d = apply(d, { op: 'setActive', id: T, playerId: ids[6], active: true }).data;
d = apply(d, { op: 'generateRound', id: T }).data;
assert.strictEqual(d.tournaments[0].rounds[1].pairings.filter((p) => p.black).length, 4); // 8 jugando
d = apply(d, { op: 'undoRound', id: T }).data;
assert.deepStrictEqual([d.tournaments[0].rounds.length, d.tournaments[0].status], [1, 'en curso']);
const back = apply(d, { op: 'undoRound', id: T }).data;
assert.deepStrictEqual([back.tournaments[0].rounds.length, back.tournaments[0].status], [0, 'borrador']);
err(() => apply(back, { op: 'undoRound', id: T }), /No hay rondas/);

// Cerrar, cerrado bloquea, reabrir. Rondas previstas agotadas.
let c = apply(apply(d, { op: 'update', id: T, item: { roundsPlan: { total: 1 } } }).data, { op: 'close', id: T }).data;
assert.strictEqual(c.tournaments[0].status, 'terminado');
err(() => apply(c, { op: 'generateRound', id: T }), /cerrado/);
err(() => apply(c, { op: 'update', id: T, item: { capacity: 3 } }), /solo puedes cambiar/);
c = apply(c, { op: 'update', id: T, item: { name: 'Abierto 2026' } }).data;
c = apply(c, { op: 'reopen', id: T }).data;
assert.strictEqual(c.tournaments[0].status, 'en curso');
err(() => apply(c, { op: 'generateRound', id: T }), /rondas previstas/, 'completo');
err(() => apply(c, { op: 'update', id: T, item: { roundsPlan: { total: 0 } } }), /1 ronda generada: no puedes dejar menos/);
err(() => apply(back, { op: 'update', id: T, item: { roundsPlan: { total: 31 } } }), /entre 1 y 30/);

// El motor devuelve algo imposible → error y nada guardado.
// Avisos del motor → texto propio en la respuesta; sin avisos, nada.
const warnEngine = { ...E, swissPair: (tt) => ({ pairings: E.swissPair(tt).pairings, warnings: ['Búsqueda limitada'] }) };
assert.ok(/Emparejamiento válido/.test(L.applyMutation(back, { op: 'generateRound', id: T }, ctx({ engine: warnEngine })).notice));
assert.strictEqual(apply(back, { op: 'generateRound', id: T }).notice, undefined);
const badEngine = { ...E, swissPair: () => [{ white: ids[0], black: ids[0] }] };
err(() => L.applyMutation(back, { op: 'generateRound', id: T }, ctx({ engine: badEngine })), /no válido/);
// Sin motor: la vista lo dice sin romper.
assert.ok(/no está disponible/.test(L.view(d.tournaments[0], null).error));

// ---------- Liga: calendario fijo, retirado pierde por incomparecencia ----------
let lg = apply(L.empty(), { op: 'create', item: { name: 'Liga de los jueves', format: 'liga' } });
const LG = lg.id;
lg = apply(lg.data, { op: 'importPlayers', id: LG, text: 'Ana\nBea\nCarla' }).data;
assert.deepStrictEqual(lg.tournaments[0].options.tiebreaks, L.DEFAULT_TB.liga);
lg = apply(lg, { op: 'generateRound', id: LG }).data;
const lp = lg.tournaments[0].players.map((p) => p.id);
assert.ok(Array.isArray(lg.tournaments[0].fixture) && lg.tournaments[0].fixture.length === 2);
err(() => apply(lg, { op: 'addPlayer', id: LG, item: { name: 'Dani' } }), /ya han empezado/);
err(() => apply(lg, { op: 'toggleBye', id: LG, playerId: lp[0], round: 2 }), /solo existen en el suizo/);
lg = apply(lg, { op: 'setResult', id: LG, round: 1, board: 1, result: '0-1' }).data;
lg = apply(lg, { op: 'setActive', id: LG, playerId: lp[2], active: false }).data;
lg = apply(lg, { op: 'generateRound', id: LG }).data;
assert.strictEqual(lg.tournaments[0].rounds[1].pairings[0].result, '+--'); // Bea contra la retirada Carla
err(() => apply(lg, { op: 'generateRound', id: LG }), /todas sus jornadas/, 'completo');
assert.ok(!('fixture' in apply(apply(lg, { op: 'undoRound', id: LG }).data, { op: 'undoRound', id: LG }).data.tournaments[0]));

// ---------- Eliminatoria: sin tablas, solo la última ronda ----------
let ko = apply(L.empty(), { op: 'create', item: { name: 'Copa', format: 'eliminatoria' } });
const KO = ko.id;
ko = apply(ko.data, { op: 'importPlayers', id: KO, text: 'Ana 1800\nBea 1700\nCarla 1600\nDani 1500' }).data;
const kp = ko.tournaments[0].players.map((p) => p.id);
const koEngine = { ...E, seeds: () => kp, knockoutNext: (tt) => (tt.rounds.length ? null : [{ white: kp[0], black: kp[3] }, { white: kp[1], black: kp[2] }]),
  bracket: () => ({ rounds: [], podium: [kp[0], kp[1], kp[2]] }) };
const kapply = (dd, m) => L.applyMutation(dd, m, ctx({ engine: koEngine }));
ko = kapply(ko, { op: 'generateRound', id: KO }).data;
err(() => kapply(ko, { op: 'setResult', id: KO, round: 1, board: 1, result: '1/2-1/2' }), /necesita un ganador/);
ko = kapply(kapply(ko, { op: 'setResult', id: KO, round: 1, board: 1, result: '1-0' }).data, { op: 'setResult', id: KO, round: 1, board: 2, result: '0-1' }).data;
err(() => kapply(ko, { op: 'generateRound', id: KO }), /ya tiene campeón/, 'completo');
assert.deepStrictEqual(L.view(ko.tournaments[0], koEngine).podium, [kp[0], kp[1], kp[2]]);

// ---------- Lector tolerante ----------
const extra = { ...d, futuro: { x: 1 }, tournaments: d.tournaments.map((tt) => ({ ...tt, campoNuevo: 'sí', when: { ...tt.when, mapa: 'z' }, players: tt.players.map((p, i) => (i ? p : { ...p, club: 'Ñ' })) })) };
const round = L.parseBackup(JSON.stringify(extra));
assert.deepStrictEqual([round.futuro, round.tournaments[0].campoNuevo, round.tournaments[0].when.mapa, round.tournaments[0].players[0].club], [{ x: 1 }, 'sí', 'z', 'Ñ']);
err(() => L.parseBackup('{'), /JSON dañado/);
err(() => L.parseBackup(JSON.stringify({ version: 2, tournaments: [] })), /más nueva/);
err(() => L.parseBackup(JSON.stringify({ tournaments: [] })), /versión/);
err(() => L.parseBackup(JSON.stringify({ version: 1, tournaments: [{ ...d.tournaments[0], rounds: [{ n: 1, pairings: [{ white: 'fantasma', black: null }] }] }] })), /no existe/);

// ---------- Almacén ----------
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'torneos-test-'));
let clock = new Date(2026, 10, 28, 10, 0, 0);
const store = createStore(dir, { now: () => clock, engine: E });
assert.deepStrictEqual(store.get(), L.empty());
const sr = store.mutate({ op: 'create', item: { name: 'Torneo de alumnos', format: 'suizo' } });
store.mutate({ op: 'importPlayers', id: sr.id, text: 'Íñigo;1500\nZoé;1400' });
const disk = JSON.parse(fs.readFileSync(store.file, 'utf8'));
assert.strictEqual(disk.tournaments[0].players[0].name, 'Íñigo');
assert.ok(!fs.readdirSync(dir).some((f) => f.endsWith('.tmp')));
// Error de validación → nada cambia en disco.
assert.throws(() => store.mutate({ op: 'addPlayer', id: sr.id, item: { name: 'zoe' } }));
assert.strictEqual(JSON.parse(fs.readFileSync(store.file, 'utf8')).tournaments[0].players.length, 2);
// Copia diaria al primer guardado del día siguiente.
clock = new Date(2026, 10, 29, 9, 0, 0);
store.mutate({ op: 'addPlayer', id: sr.id, item: { name: 'Nuevo' } });
assert.ok(store.list().some((b) => b.name === 'diaria-2026-11-29.json' && b.kind === 'diaria'));
// Exportar, importar (con copia previa) y restablecer.
const exp = path.join(dir, 'export.json');
store.exportTo(exp);
store.mutate({ op: 'delete', id: sr.id });
assert.strictEqual(store.get().tournaments.length, 0);
store.importFrom(exp);
assert.strictEqual(store.get().tournaments[0].players.length, 3);
assert.ok(store.list().some((b) => b.kind === 'previa'));
const previa = store.list().find((b) => b.kind === 'previa').name;
store.restore(previa);
assert.strictEqual(store.get().tournaments.length, 0);
assert.throws(() => store.restore('../torneos.json'), /ya no existe/);
// Borrar una copia automática: solo esa, sin tocar los torneos; nombres raros o inexistentes se rechazan.
const nCopias = store.list().length;
store.removeBackup(previa);
assert.strictEqual(store.list().length, nCopias - 1);
assert.ok(!store.list().some((b) => b.name === previa));
assert.throws(() => store.removeBackup(previa), /ya no existe/);
assert.throws(() => store.removeBackup('../torneos.json'), /ya no existe/);
fs.writeFileSync(path.join(dir, 'malo.json'), '{"version":1}');
assert.throws(() => store.importFrom(path.join(dir, 'malo.json')), /faltan los torneos/);
assert.strictEqual(store.get().tournaments.length, 0, 'importar una copia mala no cambia nada');
// Más de 7 copias previas → se podan.
for (let i = 0; i < 9; i++) { clock = new Date(2026, 10, 29, 10, 0, i); store.importFrom(exp); }
assert.strictEqual(store.list().filter((b) => b.kind === 'previa').length, 7);
// Archivo dañado: se aparta, se empieza vacío y se avisa.
fs.writeFileSync(store.file, '{ roto');
const s2 = createStore(dir, { now: () => clock });
assert.deepStrictEqual(s2.get(), L.empty());
assert.ok(/apartado/.test(s2.warning()));
assert.ok(fs.readdirSync(dir).some((f) => f.startsWith('torneos.corrupt-')));
fs.rmSync(dir, { recursive: true, force: true });

// ---------- Documentos (HTML puro y CSV) ----------
const D = require('../src/tools/torneos/documents');
const evil = apply(d, { op: 'update', id: T, item: { name: '<b>Abierto</b> & "más"', when: { notes: '<script>x</script>' } } }).data;
const et = evil.tournaments[0], viewOf = (tt) => L.view(tt, E);
const poster = D.build(evil, viewOf, { kind: 'cartel', id: T });
assert.ok(poster.html.includes('&lt;b&gt;Abierto&lt;/b&gt; &amp; &quot;más&quot;') && !poster.html.includes('<script>x'));
assert.strictEqual(poster.file, 'chedex-b-abierto-b-mas-cartel.pdf');
const mesas = D.build(evil, viewOf, { kind: 'mesas', id: T, round: 1 });
assert.ok(mesas.html.includes('Ronda 1 · mesas') && mesas.html.includes('José Pérez') && mesas.html.includes('Descanso solicitado'));
assert.ok(D.build(evil, viewOf, { kind: 'acta', id: T }).html.includes('Firma del árbitro'));
assert.ok(D.build(evil, viewOf, { kind: 'clasificacion', id: T }).html.includes('Buchholz recortado'));
err(() => D.build(evil, viewOf, { kind: 'nada', id: T }), /no válido/);
err(() => D.build(evil, viewOf, { kind: 'cartel', id: 'x' }), /ya no existe/);
err(() => D.build(back, viewOf, { kind: 'mesas', id: T }), /no hay rondas/);
const withFormula = apply(evil, { op: 'editPlayer', id: T, playerId: ids[0], item: { name: '=HYPERLINK("x")' } }).data.tournaments[0];
const csv = D.standingsCsv(withFormula, viewOf(withFormula));
assert.ok(csv.startsWith('﻿Puesto;Jugador;Rating;FIDE ID;Puntos;Buchholz recortado'));
assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`), 'fórmula neutralizada');
assert.ok(/;1;/.test(csv) || /;0,5;/.test(csv));

// ---------- Independencia: Torneos no carga nada de src/tools/crm, ni src/shared de ninguna herramienta ----------
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const srcOf = (d) => walk(path.join(__dirname, '..', 'src', d)).filter((f) => /\.(js|html|css)$/.test(f));
for (const f of srcOf('tools/torneos')) assert.ok(!/(\.\.\/)+crm\/|tools\/crm\//.test(fs.readFileSync(f, 'utf8')), `Torneos importa código del CRM: ${f}`);
for (const f of srcOf('shared')) assert.ok(!/(\.\.\/)+tools\/|src\/tools\//.test(fs.readFileSync(f, 'utf8')), `src/shared depende de una herramienta: ${f}`);

// ---------- Adaptador con el motor real (src/tools/torneos/engine) ----------
E.use(null);
const real = (fmt, text) => { const c = apply(L.empty(), { op: 'create', item: { name: 'Real', format: fmt, roundsPlan: { total: 3 } } }); return [c.id, apply(c.data, { op: 'importPlayers', id: c.id, text }).data]; };
const finish = (dd, id, pick) => { const rr = dd.tournaments[0].rounds.at(-1); for (const p of rr.pairings) if (p.black != null) dd = apply(dd, { op: 'setResult', id, round: rr.n, board: p.board, result: pick(p) }).data; return dd; };
let [RS, rs] = real('suizo', 'José Pérez;1850\nLucía Muñoz;1720\nÁlvaro Ñúñez;1600\nSofía García;1550\nHugo Ruiz\nNoemí Sáez;1450\nÓscar Íñiguez;1400\nMaría Ángeles Ortiz;1300');
const rid = rs.tournaments[0].players.map((p) => p.id);
rs = apply(apply(rs, { op: 'toggleBye', id: RS, playerId: rid[7], round: 1 }).data, { op: 'generateRound', id: RS }).data;
const kinds = rs.tournaments[0].rounds[0].pairings.filter((p) => p.black == null).map((p) => p.bye).sort();
assert.deepStrictEqual(kinds, ['half', 'pab']);
assert.strictEqual(L.view(rs.tournaments[0], E).error, '', 'clasificación con la ronda en juego');
for (let i = 0; i < 2; i++) rs = apply(finish(rs, RS, () => '1-0'), { op: 'generateRound', id: RS }).data;
rs = finish(rs, RS, () => '1/2-1/2');
err(() => apply(rs, { op: 'generateRound', id: RS }), /rondas previstas/, 'completo');
assert.strictEqual(L.view(rs.tournaments[0], E).standings.length, 8);
let [RK, rk] = real('doble-ko', 'Ana 1800\nBea 1700\nCarla 1600\nDani 1500');
for (let i = 0; i < 4; i++) rk = finish(apply(rk, { op: 'generateRound', id: RK }).data, RK, (p) => (p.board % 2 ? '1-0' : '0-1'));
err(() => apply(rk, { op: 'generateRound', id: RK }), /campeón/, 'completo');
const kv = L.view(rk.tournaments[0], E);
assert.deepStrictEqual([kv.podium.length, kv.bracket.rounds.at(-1).name, kv.bracket.losers.length], [3, 'Gran final', 2]);

// ---------- Eliminatoria: editar rating o nombre tras la ronda 1 no rehace el cuadro (siembra guardada) ----------
{
  let [EK, ek] = real('eliminatoria', 'Ana 2000\nBea 1900\nCarla 1800\nDani 1700');
  const [a, b, c, dd] = ek.tournaments[0].players.map((p) => p.id);
  ek = apply(ek, { op: 'generateRound', id: EK }).data;
  assert.deepStrictEqual(ek.tournaments[0].seeds, [a, b, c, dd]);
  assert.deepStrictEqual(ek.tournaments[0].rounds[0].pairings.map((p) => [p.white, p.black]), [[a, dd], [b, c]]);
  ek = apply(ek, { op: 'editPlayer', id: EK, playerId: dd, item: { rating: 2100 } }).data;
  ek = apply(ek, { op: 'editPlayer', id: EK, playerId: b, item: { name: 'Aaron' } }).data;
  ek = finish(ek, EK, () => '0-1'); // ganan Dani y Carla
  assert.strictEqual(L.view(ek.tournaments[0], E).error, '');
  ek = apply(ek, { op: 'generateRound', id: EK }).data;
  assert.deepStrictEqual(ek.tournaments[0].rounds[1].pairings.map((p) => [p.white, p.black]), [[dd, c]]);
  err(() => apply(ek, { op: 'removePlayer', id: EK, playerId: a }), /retíralo/);
  // Torneo anterior sin siembra guardada: se reconstruye de la ronda 1 y se fija en el siguiente cambio.
  const legacy = { ...ek, tournaments: ek.tournaments.map(({ seeds, ...x }) => x) };
  assert.strictEqual(L.view(legacy.tournaments[0], E).error, '');
  assert.deepStrictEqual(apply(legacy, { op: 'editPlayer', id: EK, playerId: a, item: { rating: 1000 } }).data.tournaments[0].seeds, [a, b, c, dd]);
  // Con pases directos (6 jugadores, cuadro de 8): Ana y Bea no juegan la ronda 1.
  let [SK, sk] = real('eliminatoria', 'Ana 2000\nBea 1900\nCarla 1800\nDani 1700\nEva 1600\nFede 1500');
  const six = sk.tournaments[0].players.map((p) => p.id);
  sk = finish(apply(sk, { op: 'generateRound', id: SK }).data, SK, () => '1-0');
  const old6 = { ...sk, tournaments: sk.tournaments.map(({ seeds, ...x }) => x) };
  assert.deepStrictEqual(E.seeds(old6.tournaments[0]), six);
  const moved = apply(old6, { op: 'editPlayer', id: SK, playerId: six[5], item: { rating: 2500, name: 'Zoe' } }).data;
  assert.deepStrictEqual(moved.tournaments[0].seeds, six);
  assert.strictEqual(apply(moved, { op: 'generateRound', id: SK }).data.tournaments[0].rounds.length, 2);
}

// ---------- Desempate «Puntos estándar» (C.07 art. 7.7): disponible, no está por defecto, llega a tabla y PDF ----------
assert.ok(L.TIEBREAKS.standardPoints[0].includes('Puntos estándar') && L.TIEBREAKS.standardPoints[1]);
assert.deepStrictEqual(L.DEFAULT_TB.suizo, ['buchholzCut1', 'buchholz', 'sonnebornBerger', 'directEncounter', 'wins']);
assert.ok(!Object.values(L.DEFAULT_TB).some((a) => a.includes('standardPoints')));
const sp = apply(rs, { op: 'update', id: RS, item: { options: { tiebreaks: ['standardPoints', 'buchholz'] } } }).data;
const spv = L.view(sp.tournaments[0], E);
assert.ok(spv.standings.every((s) => typeof s.tiebreaks.standardPoints === 'number'), 'el motor devuelve standardPoints');
assert.ok(D.build(sp, viewOf, { kind: 'clasificacion', id: RS }).html.includes('Puntos estándar (1/½/0)'));
assert.ok(D.standingsCsv(sp.tournaments[0], spv).includes('Puntos estándar (1/½/0)'));

// ---------- Importar alumnos del CRM ----------
const CS = require('../src/shared/crm-students');
const cdir = fs.mkdtempSync(path.join(os.tmpdir(), 'crm-students-test-'));
const cfile = path.join(cdir, 'crm.json');
const secret = { email: 'a@b.c', phone: 'TEL-SECRETO', notes: 'NOTA-SECRETA', goals: 'OBJ-SECRETO', payments: [{ amount: 30 }], fee: 30, contact: 'x', guardian: 'y' };
fs.writeFileSync(cfile, JSON.stringify({ version: 3, students: [
  { id: 's1', name: ' José Pérez ', level: '1450', lichess: 'jose_p', active: true, ...secret },
  { id: 's2', name: 'Lucía Muñoz', level: 'Principiante', ...secret },
  { id: 's3', name: 'Baja', level: '1800', active: false, ...secret },
  { id: 's4', name: 'Ñandú', level: 1600, lichess: 'mal usuario!', futuro: { x: 1 } },
  { id: 's5', name: '' }, null, 'x',
], payments: [{ amount: 1 }] }));
const cs = CS.readStudents(cfile);
assert.deepStrictEqual(cs, [{ name: 'José Pérez', rating: 1450, lichess: 'jose_p' }, { name: 'Lucía Muñoz', rating: null, lichess: '' }, { name: 'Ñandú', rating: 1600, lichess: '' }]);
for (const s of cs) assert.deepStrictEqual(Object.keys(s).sort(), ['lichess', 'name', 'rating'], 'nunca campos privados');
assert.ok(!/@|SECRET|amount|fee/.test(JSON.stringify(cs)));
const before = fs.readFileSync(cfile, 'utf8');
for (const content of [null, '', '{dañado', '{"students":[]}', '{"students":[{"name":"X","active":false}]}', '[]']) {
  if (content == null) fs.rmSync(cfile, { force: true }); else fs.writeFileSync(cfile, content);
  assert.throws(() => CS.readStudents(cfile), /No hay alumnos del CRM en este equipo/);
}
assert.deepStrictEqual(fs.readdirSync(cdir).sort(), ['crm.json'], 'el lector no crea ni aparta archivos');
fs.writeFileSync(cfile, before);
CS.readStudents(cfile);
assert.strictEqual(fs.readFileSync(cfile, 'utf8'), before, 'el lector no modifica el CRM');
fs.rmSync(cdir, { recursive: true, force: true });
// Mismo camino que añadir a mano: sin repetir nombres (tildes/mayúsculas), con rating o sin él.
let [IS, is] = real('suizo', 'Jose PEREZ;1850');
const ir = apply(is, { op: 'importStudents', id: IS, items: [...cs, { name: 'ñandu' }] });
assert.deepStrictEqual([ir.added, ir.skipped.map((s) => s.reason)], [2, ['repetido', 'repetido']]);
assert.deepStrictEqual(ir.data.tournaments[0].players.map((p) => [p.name, p.rating]), [['Jose PEREZ', 1850], ['Lucía Muñoz', 0], ['Ñandú', 1600]]);
assert.ok(!('lichess' in ir.data.tournaments[0].players[2]), 'solo nombre y rating');
err(() => apply(is, { op: 'importStudents', id: IS, items: [] }), /ningún alumno/);

// ---------- Suizo en otro hilo (worker_threads): mismo resultado que en el hilo principal ----------
const SW = require('../src/tools/torneos/swiss-worker');
(async () => {
  let [WS, ws] = real('suizo', Array.from({ length: 24 }, (_, i) => `Jugador ${i + 1};${2200 - i * 17}`).join('\n'));
  for (let i = 0; i < 2; i++) ws = finish(apply(ws, { op: 'generateRound', id: WS }).data, WS, (p) => (p.board % 3 ? '1-0' : '1/2-1/2'));
  const gen = { op: 'generateRound', id: WS };
  const sync = apply(ws, gen).data.tournaments[0].rounds;
  const engine = await SW.prepare(ws, gen);
  assert.ok(engine, 'el hilo arranca');
  assert.deepStrictEqual(L.applyMutation(ws, gen, ctx({ engine })).data.tournaments[0].rounds, sync);
  // Si el torneo cambia mientras el hilo calcula, se empareja de nuevo con los datos actuales.
  const changed = apply(ws, { op: 'setActive', id: WS, playerId: ws.tournaments[0].players[0].id, active: false }).data;
  assert.deepStrictEqual(L.applyMutation(changed, gen, ctx({ engine })).data.tournaments[0].rounds, apply(changed, gen).data.tournaments[0].rounds);
  assert.strictEqual(await SW.prepare(ws, { op: 'update', id: WS }), null);
  console.log('torneos: OK');
})().catch((e) => { console.error(e); process.exit(1); });
