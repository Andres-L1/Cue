// CRM v1.5.1: clases recurrentes, avisos, recibos, hojas de ejercicios y exportación .ics. Lógica pura, sin Electron.
const assert = require('assert');
const L = require('../src/tools/crm/logic');
const ICS = require('../src/tools/crm/ics');
const D = require('../src/tools/crm/documents');

let n = 0;
const ctx = (today = '2026-11-28') => ({ today, newId: () => 'id' + ++n });
const apply = (d, m, today) => L.applyMutation(d, m, ctx(today));
const err = (fn, re) => assert.throws(fn, (e) => re.test(e.message), String(re));

let d = L.empty();
d = apply(d, { kind: 'students', op: 'upsert', item: { name: 'Íñigo Muñoz-Peña' } }).data;
const S1 = d.students[0].id;
d = apply(d, { kind: 'students', op: 'upsert', item: { name: 'Zoë Ruiz' } }).data;
const S2 = d.students[1].id;
const plan = (spec, data = d) => L.planSeries(data, { studentId: S1, time: '18:00', minutes: 60, ...spec });

// ---------- Ajustes: notifyMinutes sin subir version ----------
const old = L.parseBackup(JSON.stringify({ version: 1, settings: { teacher: 'Ana', currency: '€', reminderDays: 21, lowBalance: 1, otro: 'x' } }));
assert.strictEqual(old.version, 1);
assert.strictEqual(old.settings.notifyMinutes, 10, 'archivo antiguo → valor por defecto');
assert.strictEqual(old.settings.otro, 'x', 'campo desconocido se conserva');
assert.strictEqual(apply(d, { kind: 'settings', op: 'set', item: { notifyMinutes: 0 } }).data.settings.notifyMinutes, 0);
err(() => apply(d, { kind: 'settings', op: 'set', item: { notifyMinutes: 241 } }), /entre 0 y 240/);
err(() => apply(d, { kind: 'settings', op: 'set', item: { notifyMinutes: 1.5 } }), /entre 0 y 240/);

// ---------- Series: fechas ----------
assert.deepStrictEqual([1, 2, 3, 4, 5, 6, 7].map((i) => L.isoWeekday(L.addDays('2026-11-23', i - 1))), [1, 2, 3, 4, 5, 6, 7]); // 23-nov-2026 es lunes
assert.deepStrictEqual(plan({ weekdays: [2], start: '2026-12-01', count: 3 }).dates, ['2026-12-01', '2026-12-08', '2026-12-15']);
// Empieza en un día que no toca: primera clase el siguiente martes.
assert.deepStrictEqual(plan({ weekdays: [2], start: '2026-11-28', count: 1 }).dates, ['2026-12-01']);
// Fin de mes y de año: domingos desde el 31-ene-2027; martes y jueves a fin de diciembre.
assert.deepStrictEqual(plan({ weekdays: [7], start: '2027-01-31', count: 3 }).dates, ['2027-01-31', '2027-02-07', '2027-02-14']);
assert.deepStrictEqual(plan({ weekdays: [2, 4], start: '2026-12-29', until: '2027-01-07' }).dates, ['2026-12-29', '2026-12-31', '2027-01-05', '2027-01-07']);
// Bisiesto: 29-feb-2028 (martes) y el siguiente martes 7-mar.
assert.deepStrictEqual(plan({ weekdays: [2], start: '2028-02-29', count: 2 }).dates, ['2028-02-29', '2028-03-07']);
// Cambio de hora (29-mar y 25-oct de 2026, domingos): la fecha sigue siendo la misma semana tras semana.
assert.deepStrictEqual(plan({ weekdays: [7], start: '2026-03-22', count: 3 }).dates, ['2026-03-22', '2026-03-29', '2026-04-05']);
assert.deepStrictEqual(plan({ weekdays: [7], start: '2026-10-18', count: 3 }).dates, ['2026-10-18', '2026-10-25', '2026-11-01']);
// Fin por fecha: incluye el último día; límite de 52 con aviso.
assert.deepStrictEqual(plan({ weekdays: [1], start: '2026-11-23', until: '2026-11-30' }).dates, ['2026-11-23', '2026-11-30']);
let p = plan({ weekdays: [1, 3], start: '2026-01-01', until: '2027-12-31' });
assert.deepStrictEqual([p.dates.length, p.truncated], [52, true]);
p = plan({ weekdays: [1], start: '2026-01-01', until: '2026-12-31' });
assert.deepStrictEqual([p.dates.length, p.truncated], [52, false], '52 lunes justos en 2026');
assert.strictEqual(plan({ weekdays: [1, 2, 3, 4, 5, 6, 7], start: '2026-11-01', count: 52 }).dates.length, 52);
assert.deepStrictEqual(plan({ weekdays: [6], start: '2026-11-23', until: '2026-11-27' }).dates, [], 'periodo sin ese día');
err(() => plan({ weekdays: [2], start: '2026-12-01', count: 53 }), /entre 1 y 52/);
err(() => plan({ weekdays: [2], start: '2026-12-01', count: 0 }), /entre 1 y 52/);
err(() => plan({ weekdays: [], start: '2026-12-01', count: 3 }), /al menos un día/);
err(() => plan({ weekdays: [0], start: '2026-12-01', count: 3 }), /al menos un día/);
err(() => plan({ weekdays: [8], start: '2026-12-01', count: 3 }), /al menos un día/);
err(() => plan({ weekdays: [2], start: '2026-02-30', count: 3 }), /de inicio no es válida/);
err(() => plan({ weekdays: [2], start: '2026-12-01', until: '2026-11-01' }), /anterior a la de inicio/);
err(() => plan({ weekdays: [2], start: '2026-12-01', count: 3, time: '24:00' }), /hora/);
err(() => L.planSeries(d, { studentId: 'nadie', weekdays: [2], time: '18:00', start: '2026-12-01', count: 1 }), /Elige un alumno/);
err(() => L.planSeries(L.empty(), { studentId: S1, weekdays: [2], time: '18:00', start: '2026-12-01', count: 1 }), /Elige un alumno/);

// ---------- Series: crear (sin duplicar) ----------
d = apply(d, { kind: 'lessons', op: 'upsert', item: { studentId: S1, date: '2026-12-08', time: '18:00' } }).data; // ya existe
d = apply(d, { kind: 'lessons', op: 'upsert', item: { studentId: S2, date: '2026-12-15', time: '18:00' } }).data; // otro alumno: no cuenta
d = apply(d, { kind: 'lessons', op: 'upsert', item: { studentId: S1, date: '2026-12-22', time: '17:00' } }).data; // otra hora: no cuenta
let r = apply(d, { kind: 'lessons', op: 'series', item: { studentId: S1, weekdays: [2], time: '18:00', minutes: 45, start: '2026-12-01', count: 5, note: 'Serie de los martes' } });
assert.deepStrictEqual([r.created, r.skipped], [4, 1]);
const SER = r.id;
d = r.data;
const ser = d.lessons.filter((l) => l.seriesId === SER);
assert.deepStrictEqual(ser.map((l) => l.date), ['2026-12-01', '2026-12-15', '2026-12-22', '2026-12-29']);
assert.ok(ser.every((l) => l.status === 'programada' && l.minutes === 45 && l.studentId === S1 && l.note === 'Serie de los martes' && l.id !== SER));
assert.ok(!('seriesId' in d.lessons[0]), 'clase suelta sin seriesId');
err(() => apply(d, { kind: 'lessons', op: 'series', item: { studentId: S1, weekdays: [2], time: '18:00', start: '2026-12-01', count: 5 } }), /No hay clases nuevas/);
err(() => apply(d, { kind: 'students', op: 'series', item: {} }), /Operación no válida/);
// Ida y vuelta, archivo antiguo sin seriesId y seriesId no válido.
assert.deepStrictEqual(L.parseBackup(JSON.stringify(d)), d);
const bad = JSON.parse(JSON.stringify(d));
bad.lessons[3].seriesId = '../x';
err(() => L.parseBackup(JSON.stringify(bad)), /Clase 4: Identificador no válido/);

// ---------- Series: editar y borrar «esta y las siguientes» ----------
const [a1, a2, a3, a4] = ser;
d = apply(d, { kind: 'lessons', op: 'upsert', item: { id: a1.id, status: 'hecha' } }).data;
d = apply(d, { kind: 'lessons', op: 'upsert', item: { id: a3.id, status: 'hecha', note: 'Nota propia' } }).data;
assert.deepStrictEqual(L.seriesFollowing(d, a2).map((l) => l.id), [a2.id, a3.id, a4.id]);
assert.deepStrictEqual(L.seriesFollowing(d, d.lessons[0]).map((l) => l.id), [d.lessons[0].id], 'sin serie: solo ella');
// Cambiar la hora de a2 y siguientes: a3 (hecha) no cambia; la fecha solo en a2; la nota igual no se copia.
const cur = (id) => d.lessons.find((l) => l.id === id);
d = apply(d, { kind: 'lessons', op: 'upsert', scope: 'following', item: { ...cur(a2.id), date: '2026-12-16', time: '19:30', minutes: '60' } }).data;
assert.deepStrictEqual([cur(a2.id).date, cur(a2.id).time, cur(a2.id).minutes], ['2026-12-16', '19:30', 60]);
assert.deepStrictEqual([cur(a3.id).time, cur(a3.id).note], ['18:00', 'Nota propia'], 'la hecha no cambia');
assert.deepStrictEqual([cur(a4.id).date, cur(a4.id).time, cur(a4.id).minutes, cur(a4.id).note], ['2026-12-29', '19:30', 60, 'Serie de los martes']);
assert.strictEqual(cur(a1.id).time, '18:00', 'la anterior no cambia');
// Marcar «hecha» con scope no se copia a las siguientes; «cancelada» sí.
d = apply(d, { kind: 'lessons', op: 'upsert', scope: 'following', item: { id: a2.id, status: 'hecha' } }).data;
assert.strictEqual(cur(a4.id).status, 'programada');
d = apply(d, { kind: 'lessons', op: 'upsert', item: { id: a2.id, status: 'programada' } }).data;
// Borrar desde a2: se van a2 y a4; a1 y a3 (hechas) se conservan.
const before = d.lessons.length;
r = apply(d, { kind: 'lessons', op: 'delete', scope: 'following', id: a2.id });
assert.strictEqual(r.count, 2);
assert.deepStrictEqual(r.data.lessons.filter((l) => l.seriesId === SER).map((l) => l.id), [a1.id, a3.id]);
assert.strictEqual(r.data.lessons.length, before - 2);
err(() => apply(r.data, { kind: 'lessons', op: 'delete', scope: 'following', id: a3.id }), /las ya hechas se conservan/);
err(() => apply(d, { kind: 'lessons', op: 'delete', scope: 'following', id: 'nada' }), /ya no existe/);
// «Solo esta» (sin scope) sigue borrando una sola, aunque sea de una serie.
assert.strictEqual(apply(d, { kind: 'lessons', op: 'delete', id: a4.id }).data.lessons.length, before - 1);

// ---------- Recibos ----------
let rc = L.empty();
rc = apply(rc, { kind: 'students', op: 'upsert', item: { name: 'Lucía Peña' } }).data;
const LU = rc.students[0].id;
rc = apply(rc, { kind: 'settings', op: 'set', item: { teacher: 'Andrés López' } }).data;
const pay = (date, lessons, amount = 4500) => { const x = apply(rc, { kind: 'payments', op: 'upsert', item: { studentId: LU, date, amount, lessons } }); rc = x.data; return x.id; };
const lesson = (date, status = 'hecha') => { rc = apply(rc, { kind: 'lessons', op: 'upsert', item: { studentId: LU, date, time: '18:00', status } }).data; };
const P1 = pay('2026-11-02', 4);
lesson('2026-11-03'); lesson('2026-11-10'); lesson('2026-11-17', 'cancelada'); lesson('2026-11-24');
const P2 = pay('2026-11-24', 4); // mismo día que una clase hecha: cuenta
const P3 = pay('2026-11-24', 2);
lesson('2026-11-30');
let ri = L.receiptInfo(rc, P1);
assert.deepStrictEqual([ri.number, ri.balanceAfter, ri.teacher, ri.student.name], ['20261102-01', 4, 'Andrés López', 'Lucía Peña']);
assert.deepStrictEqual([L.receiptInfo(rc, P2).number, L.receiptInfo(rc, P2).balanceAfter], ['20261124-01', 5]); // 8 pagadas − 3 hechas
assert.deepStrictEqual([L.receiptInfo(rc, P3).number, L.receiptInfo(rc, P3).balanceAfter], ['20261124-02', 7]);
err(() => L.receiptInfo(rc, 'nada'), /ya no existe/);
// Saldo negativo (clases dadas antes de pagar).
let neg = apply(L.empty(), { kind: 'students', op: 'upsert', item: { name: 'X' } }).data;
const NX = neg.students[0].id;
for (const dt of ['2026-01-05', '2026-01-12', '2026-01-19']) neg = apply(neg, { kind: 'lessons', op: 'upsert', item: { studentId: NX, date: dt, time: '10:00', status: 'hecha' } }).data;
neg = apply(neg, { kind: 'payments', op: 'upsert', item: { studentId: NX, date: '2026-01-31', amount: 0, lessons: 1 } }).data;
assert.strictEqual(L.receiptInfo(neg, neg.payments[0].id).balanceAfter, -2);
const rh = D.receiptHtml(rc, P2);
assert.ok(rh.includes('Documento informativo, no es una factura') && rh.includes('45,00 €') && rh.includes('20261124-01') && rh.includes('Andrés López') && rh.includes('5 clases'));
assert.ok(D.receiptHtml(neg, neg.payments[0].id).includes('-2 clases') && D.receiptHtml(neg, neg.payments[0].id).includes('<dd>—</dd>'), 'sin profesor → guion');
assert.ok(/^chedex-recibo-20261124-02-lucia-pena\.pdf$/.test(D.receiptFileName(rc, P3)));
const evilRc = apply(rc, { kind: 'students', op: 'upsert', item: { id: LU, name: '<b>Ñ</b> & co' } }).data;
assert.ok(D.receiptHtml(evilRc, P1).includes('&lt;b&gt;Ñ&lt;/b&gt; &amp; co') && !D.receiptHtml(evilRc, P1).includes('<b>Ñ'));

// ---------- Avisos ----------
let nv = L.empty();
nv = apply(nv, { kind: 'students', op: 'upsert', item: { name: 'María José', contact: 'Madre · 600 111 222' } }).data;
const MJ = nv.students[0].id;
const les = (date, time, status = 'programada') => { nv = apply(nv, { kind: 'lessons', op: 'upsert', item: { studentId: MJ, date, time, minutes: 60, status } }).data; };
les('2026-11-28', '09:00'); les('2026-11-28', '18:00'); les('2026-11-28', '19:00', 'cancelada'); les('2026-11-28', '20:00'); les('2026-11-29', '00:05');
const at = (h, m, day = 28) => new Date(2026, 10, day, h, m);
let sum = L.todaySummary(nv, at(10, 0));
assert.deepStrictEqual([sum.count, sum.title, sum.body], [2, 'Hoy tienes 2 clases', '18:00 María José, 20:00 María José.']);
assert.ok(!sum.body.includes('600'), 'sin contacto');
assert.strictEqual(L.todaySummary(nv, at(21, 0)), null, 'ya no quedan');
assert.strictEqual(L.todaySummary(L.empty(), at(10, 0)), null, 'sin datos');
assert.deepStrictEqual(L.dueNotices(nv, at(17, 49)), [], 'aún no (10 min por defecto)');
let due = L.dueNotices(nv, at(17, 50));
assert.strictEqual(due.length, 1);
assert.deepStrictEqual([due[0].title, due[0].body], ['Clase a las 18:00', 'María José · 60 min · empieza en 10 minutos.']);
assert.ok(!due[0].body.includes('600'));
assert.deepStrictEqual(L.dueNotices(nv, at(17, 59)).map((x) => x.body.endsWith('en 1 minuto.')), [true]);
assert.deepStrictEqual(L.dueNotices(nv, at(18, 0)), [], 'ya empezó');
assert.deepStrictEqual(L.dueNotices(nv, at(17, 55), new Set([due[0].key])), [], 'ya avisada');
assert.deepStrictEqual(L.dueNotices(nv, at(18, 55)), [], 'cancelada no avisa');
assert.strictEqual(L.dueNotices(nv, at(23, 58))[0].title, 'Clase a las 00:05', 'cruza la medianoche');
const off = apply(nv, { kind: 'settings', op: 'set', item: { notifyMinutes: 0 } }).data;
assert.deepStrictEqual(L.dueNotices(off, at(17, 55)), [], '0 = desactivado');
const big = apply(nv, { kind: 'settings', op: 'set', item: { notifyMinutes: 240 } }).data;
assert.strictEqual(L.dueNotices(big, at(14, 30)).length, 1, '09:00 ya pasó; 18:00 dentro de 240 min; 20:00 aún no');
// Clave nueva si la clase cambia de hora.
const moved = apply(nv, { kind: 'lessons', op: 'upsert', item: { id: nv.lessons[1].id, time: '18:30' } }).data;
assert.notStrictEqual(L.dueNotices(moved, at(18, 25))[0].key, due[0].key);
// Muchas clases hoy: el resumen se recorta.
let many = nv;
for (let i = 0; i < 7; i++) many = apply(many, { kind: 'lessons', op: 'upsert', item: { studentId: MJ, date: '2026-11-28', time: `1${i}:30` } }).data;
assert.ok(L.todaySummary(many, at(8, 0)).body.endsWith(' y 5 más.'));
// Cambio de hora (Europe/Madrid, 29-mar-2026 02:00 → 03:00): 45 minutos reales entre 01:45 y 03:30.
process.env.TZ = 'Europe/Madrid';
if (new Date(2026, 2, 29, 3, 30) - new Date(2026, 2, 29, 1, 45) === 45 * 6e4) {
  let dst = apply(nv, { kind: 'settings', op: 'set', item: { notifyMinutes: 60 } }).data;
  dst = apply(dst, { kind: 'lessons', op: 'upsert', item: { studentId: MJ, date: '2026-03-29', time: '03:30' } }).data;
  const x = L.dueNotices(dst, new Date(2026, 2, 29, 1, 45));
  assert.deepStrictEqual(x.map((y) => y.body.endsWith('en 45 minutos.')), [true], 'horario de verano');
  assert.deepStrictEqual(L.dueNotices(dst, new Date(2026, 2, 29, 1, 25)), [], 'aún faltan 65 min reales');
} else console.log('  (aviso) esta plataforma no aplica TZ en caliente: se omite la prueba del cambio de hora en avisos');

// ---------- .ics ----------
let ic = L.empty();
ic = apply(ic, { kind: 'students', op: 'upsert', item: { name: 'Sofía García-Ibáñez de la Torre, Villalobos; «Ñandú»\nsegunda línea' } }).data;
const SO = ic.students[0].id;
const icl = (date, time, minutes, status = 'programada') => { const x = apply(ic, { kind: 'lessons', op: 'upsert', item: { studentId: SO, date, time, minutes, status, note: 'Nota privada' } }); ic = x.data; return x.id; };
const I1 = icl('2026-11-28', '23:30', 90); icl('2026-12-31', '18:00', 60, 'cancelada'); icl('2027-03-01', '10:00', 60); icl('2026-11-27', '10:00', 60);
assert.deepStrictEqual(ICS.checkOpts({}, ic, '2026-11-28'), { from: '2026-11-28', to: '2027-02-26', studentId: '' }, 'próximos 90 días');
let out = ICS.buildIcs(ic, ICS.checkOpts({}, ic, '2026-11-28'), new Date(Date.UTC(2026, 10, 28, 9, 5, 7)));
assert.strictEqual(out.count, 2, 'fuera de rango: ayer y marzo');
const txt = out.text;
assert.ok(txt.endsWith('\r\n') && !/[^\r]\n/.test(txt), 'CRLF');
for (const line of txt.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'línea ≤ 75 octetos: ' + line);
const unfolded = txt.replace(/\r\n /g, '');
assert.ok(unfolded.includes('SUMMARY:Clase · Sofía García-Ibáñez de la Torre\\, Villalobos\\; «Ñandú»\\nsegunda línea'));
assert.ok(unfolded.includes(`UID:${I1}@crm.chedex.app`) && unfolded.includes('DTSTAMP:20261128T090507Z'));
assert.ok(unfolded.includes('DTSTART:20261128T233000\r\nDTEND:20261129T010000'), 'fin cruza la medianoche');
assert.ok(unfolded.includes('STATUS:CANCELLED') && !unfolded.includes('Nota privada'));
assert.ok(/^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\nPRODID:/.test(txt) && unfolded.split('BEGIN:VEVENT').length === 3 && unfolded.split('END:VEVENT').length === 3);
assert.strictEqual(ICS.buildIcs(ic, { from: '2026-11-28', to: '2026-12-31', studentId: SO }).text.replace(/\r\n /g, '').match(/UID:.*/g).join(), out.text.replace(/\r\n /g, '').match(/UID:.*/g).join(), 'UID estable');
// El plegado no parte caracteres multibyte (cada trozo es UTF-8 válido).
const f = ICS.fold('X:' + 'ñ'.repeat(100));
assert.ok(f.split('\r\n').every((l) => Buffer.byteLength(l) <= 75 && !l.includes('�')) && f.replace(/\r\n /g, '') === 'X:' + 'ñ'.repeat(100));
assert.strictEqual(ICS.fold('corta'), 'corta');
assert.strictEqual(ICS.escText('a\\b;c,d\r\ne'), 'a\\\\b\\;c\\,d\\ne');
assert.strictEqual(ICS.buildIcs(L.empty(), { from: '2026-11-28', to: '2026-12-01', studentId: '' }).count, 0, 'lista vacía');
assert.deepStrictEqual(ICS.checkOpts({ from: '2026-12-01' }, ic, '2026-11-28'), { from: '2026-12-01', to: '', studentId: '' });
err(() => ICS.checkOpts({ from: '2026-12-01', to: '2026-11-01' }, ic), /posterior/);
err(() => ICS.checkOpts({ from: '2026-02-30' }, ic), /no son válidas/);
err(() => ICS.checkOpts({ studentId: 'nadie' }, ic), /no existe/);
assert.strictEqual(ICS.fileName('2026-11-28'), 'chedex-agenda-2026-11-28.ics');

// ---------- Hojas de ejercicios ----------
let tk = apply(L.empty(), { kind: 'students', op: 'upsert', item: { name: 'Hugo Núñez' } }).data;
const HU = tk.students[0].id;
const task = (title, fen, kind = 'posicion', note = '') => { const x = apply(tk, { kind: 'tasks', op: 'upsert', item: { title, kind, fen, pgn: kind === 'partida' ? '1. e4 e5' : '', note } }); tk = x.data; return x.id; };
const TW = task('Mate en 2 <blancas>', '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', 'posicion', 'Td8+ Txd8 …');
const TB = task('Juegan negras', '3r2k1/5ppp/8/8/8/8/5PPP/6K1 b - - 0 1');
const TBAD = task('Rota', 'esto no es una fen');
const TP = task('Partida', '', 'partida');
let so = D.checkSheetOpts({ taskIds: [TW, TB, TW], studentId: HU, solutions: true, title: '  ' }, tk);
assert.deepStrictEqual([so.title, so.studentName, so.tasks.length, so.solutions], ['Hoja de ejercicios', 'Hugo Núñez', 2, true], 'repetidas se quitan');
let html = D.sheetHtml(tk, so, '2026-11-28');
assert.ok(html.includes('Mate en 2 &lt;blancas&gt;') && !html.includes('<blancas>'));
assert.ok(html.includes('Juegan blancas') && html.includes('Juegan negras') && html.includes('Soluciones') && html.includes('Td8+ Txd8') && html.includes('Sin nota.'));
assert.ok(html.includes('28/11/2026') && html.includes('Hugo Núñez') && !/https?:/.test(html.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/g, '')), 'sin URLs de red');
assert.strictEqual((html.match(/class="sq/g) || []).length, 128, '2 tableros de 64 casillas');
// Orientación: con blancas abajo, la primera casilla es a8 (vacía en TW); con negras, h1 (rey blanco en g1 → segunda casilla).
const bw = D.board(so.tasks[0].fen), bb = D.board(so.tasks[1].fen);
assert.ok(bw.startsWith('<div class="bd"><div class="sq"><i class="r">8</i></div>'), 'a8 clara arriba a la izquierda');
assert.ok(bb.startsWith('<div class="bd"><div class="sq"><i class="r">1</i></div><div class="sq d"><img src="../board-video/renderer/pieces/wK.svg"'), 'girado para negras');
assert.ok(!D.sheetHtml(tk, D.checkSheetOpts({ taskIds: [TW] }, tk), '2026-11-28').includes('Soluciones'), 'sin soluciones por defecto');
assert.ok(/^chedex-hoja-ejercicios-hugo-nunez-2026-11-28\.pdf$/.test(D.sheetFileName(so, '2026-11-28')));
assert.strictEqual(D.sheetFileName({ studentName: '' }, '2026-11-28'), 'chedex-hoja-ejercicios-2026-11-28.pdf');
err(() => D.checkSheetOpts({ taskIds: [] }, tk), /al menos una/);
err(() => D.checkSheetOpts({}, tk), /al menos una/);
err(() => D.checkSheetOpts({ taskIds: Array.from({ length: 13 }, (_, i) => 'x' + i) }, tk), /Máximo 12/);
err(() => D.checkSheetOpts({ taskIds: [TW, TBAD] }, tk), /La FEN de «Rota» no es válida/);
err(() => D.checkSheetOpts({ taskIds: [TP] }, tk), /no tiene una posición/);
err(() => D.checkSheetOpts({ taskIds: ['nada'] }, tk), /ya no existe/);
err(() => D.checkSheetOpts({ taskIds: [TW], studentId: 'nadie' }, tk), /alumno no existe/);
err(() => D.checkSheetOpts({ taskIds: [TW], title: 'x'.repeat(121) }, tk), /demasiado largo/);
// 12 posiciones: válido.
const ids12 = Array.from({ length: 12 }, (_, i) => task('P' + i, '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1'));
assert.strictEqual(D.checkSheetOpts({ taskIds: ids12 }, tk).tasks.length, 12);

// ---------- Compatibilidad hacia delante: campos desconocidos se conservan ----------
// (v1.5.2: `plans` y `student.plan` pasaron a ser campos conocidos; aquí se usan otros nombres desconocidos: bonos/bono.)
{
  const os = require('os'), fs = require('fs'), path = require('path');
  const { createStore } = require('../src/tools/crm/store');
  const future = {
    version: 1, bonos: [{ id: 'pl1', name: 'Bono mensual', price: 12000 }], extraRoot: { a: [1, 2] },
    settings: { teacher: 'Ana', currency: '€', reminderDays: 21, lowBalance: 1, theme: 'claro' },
    students: [{ id: 's1', name: 'Nuño Ávila', bono: 'pl1', notes: [{ id: 'n1', date: '2026-11-01', text: 'Bien', mood: 3 }], createdAt: '2026-10-01' }],
    lessons: [{ id: 'l1', studentId: 's1', date: '2026-11-03', time: '18:00', status: 'hecha', xyz: { room: 2 } }],
    payments: [{ id: 'p1', studentId: 's1', date: '2026-11-01', amount: 4500, lessons: 4, planId: 'pl1' }],
    tasks: [{ id: 't1', title: 'Mate', fen: '', assigned: [{ studentId: 's1', date: '2026-11-02', done: false, score: 7 }], tags: ['finales'] }],
  };
  const keep = (x) => {
    assert.deepStrictEqual(x.bonos, future.bonos);
    assert.deepStrictEqual(x.extraRoot, future.extraRoot);
    assert.strictEqual(x.settings.theme, 'claro');
    assert.strictEqual(x.students[0].bono, 'pl1');
    assert.strictEqual(x.students[0].notes[0].mood, 3);
    assert.deepStrictEqual(x.lessons[0].xyz, { room: 2 });
    assert.strictEqual(x.payments[0].planId, 'pl1');
    assert.deepStrictEqual(x.tasks[0].tags, ['finales']);
    assert.strictEqual(x.tasks[0].assigned[0].score, 7);
  };
  const parsed = L.parseBackup(JSON.stringify(future), '2026-11-28');
  keep(parsed);
  assert.deepStrictEqual(L.parseBackup(JSON.stringify(parsed), '2026-11-28'), parsed, 'ida y vuelta estable');
  // Leer con el almacenamiento, editar un alumno, una clase y los ajustes: al guardar siguen intactos.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-crm-fwd-'));
  fs.writeFileSync(path.join(dir, 'crm.json'), JSON.stringify(future));
  const st = createStore(dir, { now: () => new Date(2026, 10, 28, 10) });
  assert.strictEqual(st.warning(), '');
  st.mutate({ kind: 'students', op: 'upsert', item: { id: 's1', name: 'Nuño Ávila Saïd', level: '1300' } });
  st.mutate({ kind: 'lessons', op: 'upsert', item: { id: 'l1', note: 'Final de torres' } });
  st.mutate({ kind: 'settings', op: 'set', item: { notifyMinutes: 5 } });
  st.mutate({ kind: 'lessons', op: 'series', item: { studentId: 's1', weekdays: [2], time: '18:00', start: '2026-12-01', count: 2 } });
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'crm.json'), 'utf8'));
  keep(saved);
  assert.deepStrictEqual([saved.students[0].name, saved.lessons[0].note, saved.settings.notifyMinutes, saved.version], ['Nuño Ávila Saïd', 'Final de torres', 5, 1]);
  assert.ok(!fs.readdirSync(dir).some((x) => x.startsWith('crm.corrupt-')), 'no se aparta');
  // Importar una copia también los conserva.
  const imp = path.join(dir, 'copia.json');
  fs.writeFileSync(imp, JSON.stringify(future));
  st.importFrom(imp);
  keep(JSON.parse(fs.readFileSync(path.join(dir, 'crm.json'), 'utf8')));
  // Un campo conocido no válido sigue invalidando (aunque haya desconocidos); version 2 sigue siendo «más nueva».
  const badKnown = JSON.parse(JSON.stringify(future));
  badKnown.lessons[0].time = '25:00';
  err(() => L.parseBackup(JSON.stringify(badKnown)), /Clase 1: La hora/);
  badKnown.lessons[0].time = '18:00'; badKnown.students[0].lichess = 'no vale!';
  err(() => L.parseBackup(JSON.stringify(badKnown)), /Alumno 1: El usuario de Lichess/);
  err(() => L.parseBackup(JSON.stringify({ ...future, version: 2 })), /más nueva/);
  fs.writeFileSync(path.join(dir, 'crm.json'), JSON.stringify({ ...future, settings: { ...future.settings, notifyMinutes: 'x' } }));
  const st2 = createStore(dir, { now: () => new Date(2026, 10, 28, 11) });
  assert.deepStrictEqual(st2.get(), L.empty());
  assert.ok(/apartado/.test(st2.warning()), 'conocido inválido → se aparta');
}

// ---------- v1.7.0: «Repetir cada semana» al crear o editar una clase, y borrar toda la serie ----------
{
  const OLD = require('./fixtures/crm-logic-1.5.1');
  let w = L.empty();
  w = apply(w, { kind: 'students', op: 'upsert', item: { name: 'Ana' } }).data;
  const A = w.students[0].id;
  w = apply(w, { kind: 'students', op: 'upsert', item: { name: 'Berta' } }).data;
  const B = w.students[1].id;
  const ofSer = (data, sid) => data.lessons.filter((l) => l.seriesId === sid).map((l) => l.date).sort();
  const noRepeat = (data) => assert.ok(data.lessons.every((l) => !('repeat' in l)), 'repeat nunca se guarda');
  // Crear con repeat count (2-dic-2026 es miércoles): la clase + 3 semanas, misma hora y duración, nota vacía, programadas.
  let r1 = apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', minutes: 45, status: 'hecha', note: 'Primera', repeat: { count: 3 } } });
  assert.deepStrictEqual([r1.created, r1.skipped], [3, 0]);
  const first = r1.data.lessons.find((l) => l.id === r1.id);
  assert.ok(first.seriesId && first.seriesId !== first.id, 'la clase pasa a tener serie');
  assert.deepStrictEqual([first.status, first.note], ['hecha', 'Primera']);
  assert.deepStrictEqual(ofSer(r1.data, first.seriesId), ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23']);
  assert.ok(r1.data.lessons.filter((l) => l.id !== first.id).every((l) => l.studentId === A && l.time === '10:30' && l.minutes === 45 && l.status === 'programada' && l.note === ''));
  noRepeat(r1.data);
  // Crear con repeat until (incluido); hasta antes de la siguiente semana o igual a la fecha → error en español.
  const r2 = apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { until: '2026-12-23' } } });
  assert.deepStrictEqual([r2.created, ofSer(r2.data, r2.data.lessons[0].seriesId).length], [3, 4]);
  err(() => apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { until: '2026-12-02' } } }), /posterior a la de la clase/);
  err(() => apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { until: '2026-12-05' } } }), /No hay clases nuevas/);
  err(() => apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: 'cada semana' } }), /Datos no válidos/);
  // repeat ausente, null o false: como antes (sin serie, sin created).
  for (const rep of [undefined, null, false]) {
    const r = apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: rep } });
    assert.ok(!('seriesId' in r.data.lessons[0]) && r.created === undefined && r.data.lessons.length === 1);
    noRepeat(r.data);
  }
  // Límite 52 en total contando la clase: count 52 no vale; until lejano se recorta a 51 más.
  err(() => apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { count: 52 } } }), /entre 1 y 51/);
  err(() => apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { count: 0 } } }), /entre 1 y 51/);
  const r3 = apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { until: '2029-01-01' } } });
  assert.deepStrictEqual([r3.created, r3.data.lessons.length], [51, 52]);
  assert.strictEqual(r3.data.lessons[51].date, L.addDays('2026-12-02', 51 * 7));
  assert.strictEqual(apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { count: 51 } } }).created, 51);
  // Duplicados: una clase de Ana el 16-dic a las 10:30 se salta (cuenta para count); otra hora u otro alumno no.
  let w2 = apply(w, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-16', time: '10:30', note: 'Ya estaba' } }).data;
  w2 = apply(w2, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-09', time: '11:00' } }).data;
  w2 = apply(w2, { kind: 'lessons', op: 'upsert', item: { studentId: B, date: '2026-12-23', time: '10:30' } }).data;
  const r4 = apply(w2, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { count: 3 } } });
  assert.deepStrictEqual([r4.created, r4.skipped], [2, 1]);
  const sid4 = r4.data.lessons.find((l) => l.id === r4.id).seriesId;
  assert.deepStrictEqual(ofSer(r4.data, sid4), ['2026-12-02', '2026-12-09', '2026-12-23']);
  assert.strictEqual(r4.data.lessons.filter((l) => l.date === '2026-12-16').length, 1, 'no duplica');
  // Todo o nada: si todas existen ya, error y no se crea ni se guarda la clase.
  const w3 = apply(w2, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-09', time: '10:30' } }).data;
  const snap = JSON.stringify(w3);
  err(() => apply(w3, { kind: 'lessons', op: 'upsert', item: { studentId: A, date: '2026-12-02', time: '10:30', repeat: { count: 2 } } }), /No hay clases nuevas/);
  assert.strictEqual(JSON.stringify(w3), snap, 'applyMutation no toca los datos');
  // Editar una clase suelta → pasa a serie (se mueve al miércoles 9 a las 12:00 y se repite 2 semanas).
  const loose = w2.lessons.find((l) => l.note === 'Ya estaba');
  const r5 = apply(w2, { kind: 'lessons', op: 'upsert', item: { id: loose.id, date: '2026-12-09', time: '12:00', repeat: { count: 2 } } });
  const ed = r5.data.lessons.find((l) => l.id === loose.id);
  assert.ok(ed.seriesId && r5.id === loose.id && r5.created === 2);
  assert.deepStrictEqual(ofSer(r5.data, ed.seriesId), ['2026-12-09', '2026-12-16', '2026-12-23']);
  assert.ok(!r5.data.lessons.some((l) => l.date === '2026-12-16' && l.time === '10:30'), 'su fecha y hora antiguas no cuentan como duplicado');
  noRepeat(r5.data);
  // Clase ya en una serie con repeat: mismas serie, empieza tras la última clase de la serie (no solapa).
  const sid1 = first.seriesId;
  const r6 = apply(r1.data, { kind: 'lessons', op: 'upsert', item: { id: first.id, repeat: { count: 2 } } });
  assert.deepStrictEqual([r6.created, ofSer(r6.data, sid1)], [2, ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30', '2027-01-06']]);
  assert.ok(!r6.data.lessons.some((l) => l.seriesId && l.seriesId !== sid1), 'no crea otra serie');
  err(() => apply(r1.data, { kind: 'lessons', op: 'upsert', item: { id: first.id, repeat: { until: '2026-12-23' } } }), /posterior a la última clase de la serie/);
  // Borrar toda la serie (scope 'all'): anteriores y posteriores salvo las hechas; otras clases intactas.
  const ser1 = r1.data.lessons.filter((l) => l.seriesId === sid1).sort((a, b) => (a.date < b.date ? -1 : 1));
  let w4 = apply(r1.data, { kind: 'lessons', op: 'upsert', item: { studentId: B, date: '2026-12-09', time: '10:30' } }).data;
  w4 = apply(w4, { kind: 'lessons', op: 'upsert', item: { id: ser1[2].id, status: 'hecha' } }).data;
  const r7 = apply(w4, { kind: 'lessons', op: 'delete', scope: 'all', id: ser1[3].id });
  assert.strictEqual(r7.count, 2);
  assert.deepStrictEqual(r7.data.lessons.filter((l) => l.seriesId === sid1).map((l) => l.id).sort(), [ser1[0].id, ser1[2].id].sort(), 'las hechas se conservan');
  assert.strictEqual(r7.data.lessons.length, w4.lessons.length - 2);
  err(() => apply(r7.data, { kind: 'lessons', op: 'delete', scope: 'all', id: ser1[0].id }), /las ya hechas se conservan/);
  err(() => apply(w4, { kind: 'lessons', op: 'delete', scope: 'all', id: 'nada' }), /ya no existe/);
  // Clase suelta con scope 'all': solo ella. 'this' y 'following' sin cambios.
  const bLesson = w4.lessons.find((l) => l.studentId === B);
  assert.deepStrictEqual(apply(w4, { kind: 'lessons', op: 'delete', scope: 'all', id: bLesson.id }).count, 1);
  assert.strictEqual(apply(w4, { kind: 'lessons', op: 'delete', id: ser1[1].id }).data.lessons.length, w4.lessons.length - 1);
  assert.strictEqual(apply(w4, { kind: 'lessons', op: 'delete', scope: 'following', id: ser1[1].id }).count, 2);
  // Archivo: version 1, ida y vuelta estable, y el lector de la 1.5.1 lo lee igual (seriesId ya existía).
  assert.strictEqual(r6.data.version, 1);
  assert.deepStrictEqual(L.parseBackup(JSON.stringify(r6.data)), r6.data);
  assert.deepStrictEqual(OLD.parseBackup(JSON.stringify(r6.data)), r6.data);
  // Almacenamiento: archivo viejo sin seriesId; un repeat no válido no escribe nada; uno válido no toca las demás clases.
  const os = require('os'), fs = require('fs'), path = require('path');
  const { createStore } = require('../src/tools/crm/store');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cue-crm-rep-'));
  const oldFile = { version: 1, settings: { teacher: '', currency: '€', reminderDays: 21, lowBalance: 1 }, students: [{ id: 's1', name: 'Ana' }],
    lessons: [{ id: 'l1', studentId: 's1', date: '2026-12-02', time: '10:30', minutes: 60, status: 'hecha', note: 'Vieja' }, { id: 'l2', studentId: 's1', date: '2026-12-03', time: '18:00', minutes: 60, status: 'programada', note: '' }], payments: [], tasks: [] };
  fs.writeFileSync(path.join(dir, 'crm.json'), JSON.stringify(oldFile));
  const st = createStore(dir, { now: () => new Date(2026, 10, 30, 10) });
  const raw = () => fs.readFileSync(path.join(dir, 'crm.json'), 'utf8');
  st.mutate({ kind: 'settings', op: 'set', item: { teacher: 'Prof' } });
  const before = raw();
  err(() => st.mutate({ kind: 'lessons', op: 'upsert', item: { id: 'l1', repeat: { count: 99 } } }), /entre 1 y 51/);
  assert.strictEqual(raw(), before, 'todo o nada: no se escribe');
  const res = st.mutate({ kind: 'lessons', op: 'upsert', item: { id: 'l1', repeat: { count: 1 } } });
  assert.deepStrictEqual([res.created, res.skipped], [1, 0]);
  const saved = JSON.parse(raw());
  assert.strictEqual(saved.version, 1);
  assert.ok(saved.lessons[0].seriesId && saved.lessons[2].seriesId === saved.lessons[0].seriesId && saved.lessons[2].date === '2026-12-09');
  assert.deepStrictEqual(saved.lessons[1], oldFile.lessons[1], 'las demás clases quedan igual');
  assert.ok(!raw().includes('repeat'));
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log('crm v1.5.1 OK');
