// Arnés de interfaz del CRM. Uso: node_modules\.bin\electron test/ui/crm.ui.js [--update]
const T = require('./lib.js').setup('crm');
const path = require('path'), fs = require('fs');
const L = require(path.join(T.ROOT, 'src/tools/crm/logic.js'));

// Datos de ejemplo en el userData temporal.
function seed(today) {
  const d = (n) => L.addDays(today, n);
  const names = [['Lucía Muñoz Peña', 'lucia_m', '1450'], ['Álvaro Pérez Núñez', '', 'Principiante'], ['Sofía García-Ibáñez', 'sofi_chess', '1720'], ['Hugo Ruiz', '', '1180']];
  const students = names.map(([name, lichess, level], i) => ({ id: 's' + i, name, lichess, level, contact: '', goals: i ? '' : 'Mejorar los finales.',
    notes: i ? [] : [{ id: 'n0', date: d(-6), text: 'Buen avance en táctica.' }], active: true, createdAt: d(-120) }));
  const lessons = [], payments = [];
  students.forEach((s, i) => {
    for (let w = 4; w >= 1; w--) lessons.push({ id: `l${i}-${w}`, studentId: s.id, date: d(-7 * w + i), time: '17:00', minutes: 60, status: 'hecha', note: '' });
    lessons.push({ id: `l${i}-p`, studentId: s.id, date: d(i % 3), time: '18:30', minutes: 60, status: 'programada', note: '' });
    payments.push({ id: 'p' + i, studentId: s.id, date: d(-30), amount: 12000, lessons: 4, note: 'Bono 4 clases' });
  });
  const tasks = [
    { id: 't0', title: 'Mate en 2 con torre', kind: 'posicion', fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', pgn: '', link: '', note: 'Juegan blancas.', assigned: [{ studentId: 's0', date: d(-5), done: false }] },
    { id: 't1', title: 'Oposición', kind: 'posicion', fen: '8/8/8/4k3/8/4K3/4P3/8 w - - 0 1', pgn: '', link: '', note: '', assigned: [] },
    { id: 't2', title: 'Mate del pastor', kind: 'partida', fen: '', pgn: '1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#', link: '', note: '', assigned: [] },
  ];
  return { version: 1, settings: { teacher: 'Profesor de prueba', currency: '€', reminderDays: 21, lowBalance: 1 }, students, lessons, payments, tasks };
}
fs.mkdirSync(path.join(T.userData, 'crm'));
fs.writeFileSync(path.join(T.userData, 'crm', 'crm.json'), JSON.stringify(seed(L.todayISO())));

T.run(async () => {
  const { ok, wait, H } = T;
  let win = await T.openTool('src/tools/crm/index.js');
  const u = T.ui(win);
  const title = async () => (await u.texts('#viewTitle'))[0];
  const nav = async (v, expected) => { await u.k('nav-' + v); await wait(300); const t = await title(); ok(t === expected, `${v}: título «${t}»`); };

  ok(await u.js(`typeof window.require === 'undefined' && typeof window.CrmLogic === 'object'`), 'sin require en la página y CrmLogic cargado');

  // Plan de estudio para un alumno, por la API, y recarga.
  const r = await u.js(`crm.save({ kind: 'plans', op: 'upsert', item: CrmLogic.planFromTemplate('principiante') })`);
  ok(r.ok, 'plan creado desde plantilla ' + (r.error || ''));
  ok((await u.js(`crm.save({ kind: 'students', op: 'assignPlan', id: 's0', planId: ${JSON.stringify(r.id)} })`)).ok, 'plan asignado a s0');
  win.webContents.reload(); await new Promise((res) => win.webContents.once('did-finish-load', res)); await wait(700);

  // Inicio.
  await nav('inicio', 'Cuadro de mando');
  ok(await u.count('#view .panel') >= 3, 'inicio: paneles del cuadro de mando');

  // Agenda: mes y semana.
  await nav('agenda', 'Agenda');
  ok(await u.count('.add-day') > 0, 'agenda: botones «+» por día');
  await u.clickText('.seg button', 'Semana');
  ok(await u.count('.wcard') > 0, 'agenda semana: tarjetas de clase');
  await u.clickText('.seg button', 'Mes');

  // Alumnos y ficha.
  await nav('alumnos', 'Alumnos');
  ok(await u.count('[data-k^="srow-"]') === 4, 'alumnos: 4 en la lista');
  ok(await u.has('[data-k="al-search"]'), 'alumnos: buscador');
  await u.k('srow-s0');
  ok((await u.texts('.ficha-id h2'))[0] === 'Lucía Muñoz Peña', 'ficha: nombre del alumno');
  ok(await u.has('[data-k="tab-ficha"]') && await u.has('[data-k="tab-plan"]'), 'ficha: pestañas Ficha y Plan');
  ok(await u.has('.note-form textarea') && await u.has('.lrows'), 'ficha: notas y clases');
  await u.k('tab-plan');
  ok(await u.count('#fichaPanel .topic') > 0, 'pestaña plan: temas del plan');
  await u.click('#fichaPanel [data-k^="ts-"]'); await wait(300);
  ok((await u.js(`crm.get()`)).data.students.find((s) => s.id === 's0').plan.topics.some((t) => t.status !== 'pendiente'), 'pestaña plan: cambiar estado de un tema guarda');
  await u.k('tab-ficha');
  ok(await u.has('.note-form'), 'vuelta a la pestaña ficha');

  // Cobros.
  await nav('cobros', 'Cobros');
  ok(await u.has('[data-k="co-search"]') && await u.count('#view table tbody tr') >= 4, 'cobros: buscador y tabla');

  // Tareas y hoja de ejercicios.
  await nav('tareas', 'Tareas');
  ok(await u.count('.task') === 3, 'tareas: 3 tareas');
  await u.k('a-sheet'); await wait(300);
  ok(await u.dlg() && await u.count('dialog[open] input[type=checkbox]') >= 2, 'diálogo hoja de ejercicios con posiciones');
  await u.click('dialog[open] input[type=checkbox]', 0);
  H.nextSave = path.join(T.out, 'hoja.pdf');
  await u.clickText('dialog[open] button', 'Generar PDF');
  await T.until(() => fs.existsSync(H.nextSave) && fs.statSync(H.nextSave).size > 1000, 15000);
  ok(fs.existsSync(H.nextSave) && fs.readFileSync(H.nextSave).slice(0, 4).toString() === '%PDF', 'hoja de ejercicios: PDF generado');
  ok(!(await u.dlg()), 'diálogo cerrado tras generar');
  H.nextSave = null;

  // Plan de estudio (editor).
  await nav('planes', 'Plan de estudio');
  ok(await u.count('[data-k^="prow-"]') === 1, 'planes: 1 plan en la lista');
  ok(await u.has('.detail-pane') && await u.has('[data-k="pd-dup"]'), 'planes: detalle con acciones');
  await u.k('a-plan'); await wait(300);
  ok(await u.dlg(), 'planes: diálogo «Nuevo plan»');
  await u.key('Escape'); await wait(200);
  ok(!(await u.dlg()), 'Esc cierra el diálogo');

  // Recordatorios e informes (solo presencia).
  await nav('recordatorios', 'Recordatorios');
  await nav('informes', 'Informes');
  ok(await u.has('[data-k="rep-go"]'), 'informes: botón generar');

  // Ajustes.
  await nav('ajustes', 'Ajustes');
  ok(await u.has('#setD') && await u.has('[data-k="set-save"]'), 'ajustes: formulario');
  ok(await u.has('.backups'), 'ajustes: lista de copias');

  T.snapshot({ 'window.crm': await u.apiKeys('crm'), 'window.CrmLogic': await u.apiKeys('CrmLogic') });
});
