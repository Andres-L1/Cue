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

  // ---------- Formularios y flujos que guardan (altas, ediciones, validaciones, series, recibo, .ics, PDF, copia) ----------
  // Con otras ventanas de Electron abiertas a la vez, la del CRM puede quedar en segundo plano y Chromium retrasa sus eventos.
  win.webContents.setBackgroundThrottling(false);
  const data = async () => (await u.js('crm.get()')).data;
  const top = `[...document.querySelectorAll('dialog[open]')].pop()`; // el diálogo de arriba (choose/ask se abren sobre el formulario)
  const fill = (label, v) => u.js(`(() => {
    const f = [...${top}.querySelectorAll('.field')].find((x) => { const l = x.querySelector('label,.flabel'); return l && l.textContent.replace(/ \\*$/, '').trim() === ${JSON.stringify(label)}; });
    if (!f) throw new Error('no existe el campo ' + ${JSON.stringify(label)});
    const v = ${JSON.stringify(v)}, e = f.querySelector('.checks') ? null : f.querySelector('textarea,select,input');
    if (!e) f.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = v.includes(c.value); });
    else if (e.type === 'checkbox') e.checked = v; else e.value = v;
    f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const msgs = () => u.js(`[...${top}.querySelectorAll('.field-msg,.form-error')].map((e) => e.textContent).filter(Boolean)`);
  const preview = async () => (await u.js(`(${top}.querySelector('.preview') || {}).textContent || ''`));
  // Tras pulsar, espera a que el formulario termine de guardar (su botón se desactiva mientras tanto).
  const idle = async () => { await wait(300); await T.until(async () => !(await u.has('dialog[open] button[type=submit]:disabled')), 10000); await wait(150); };
  const submit = async () => { await u.js(`${top}.querySelector('button[type=submit]').click()`); await idle(); };
  const pick = async (text) => { win.focus(); await u.js(`[...${top}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)}).click()`); await idle(); };
  // Comprobación sobre los datos guardados: espera hasta 10 s (guardar escribe el archivo y la copia diaria).
  const okw = async (fn, msg) => ok(await T.until(async () => { try { return !!(await fn(await data())); } catch { return false; } }, 10000), msg);
  // Clic por JS (no por coordenadas): un aviso flotante no puede tapar el botón.
  const kk = async (dk) => { if (!(await u.js(`(() => { const e = document.querySelector('[data-k="${dk}"]'); if (e) e.click(); return !!e; })()`))) throw new Error('no existe ' + dk); await wait(250); };
  const fileOk = async (name, check) => { const f = path.join(T.out, name); H.nextSave = f; await check(); await T.until(() => fs.existsSync(f) && fs.statSync(f).size > 0, 15000); H.nextSave = null; return fs.existsSync(f) ? fs.readFileSync(f) : Buffer.alloc(0); };

  // Alta de alumno: validaciones y guardado (el Lichess se limpia en la lógica).
  await nav('alumnos', 'Alumnos');
  await kk('a-student'); await wait(300);
  await submit();
  ok((await msgs()).includes('Escribe el nombre del alumno.') && await u.dlg(), 'alta alumno: nombre obligatorio');
  await fill('Nombre', 'Alumno Prueba'); await fill('Usuario de Lichess', 'x'); await submit();
  ok((await msgs()).some((m) => m.startsWith('Solo letras')), 'alta alumno: Lichess no válido');
  await fill('Usuario de Lichess', 'https://lichess.org/@/tester_1'); await submit();
  let D = await data();
  const ns = D.students.find((s) => s.name === 'Alumno Prueba');
  ok(!(await u.dlg()) && ns && ns.lichess === 'tester_1' && D.students.length === 5, 'alta alumno: guardado');
  ok((await u.texts('.ficha-id h2'))[0] === 'Alumno Prueba', 'alta alumno: se abre su ficha');
  const sid = ns ? ns.id : '';
  await kk('f-edit'); await wait(300); await fill('Nivel o ELO', '1300'); await submit();
  await okw((d) => d.students.find((s) => s.id === sid).level === '1300', 'editar alumno: guardado');

  // Nota de progreso.
  await u.click('.note-form button[type=submit]');
  ok((await u.texts('.note-form .field-msg'))[0] === 'Escribe la nota.', 'nota: texto obligatorio');
  await u.setVal('.note-form textarea', 'Primera nota'); await u.click('.note-form button[type=submit]'); await wait(300);
  await okw((d) => d.students.find((s) => s.id === sid).notes.length === 1, 'nota: añadida');

  // Clase desde la ficha: validación de duración y guardado.
  await kk('f-lesson'); await wait(300);
  await fill('Duración (minutos)', '0'); await submit();
  ok((await msgs()).includes('Entre 1 y 600 minutos.'), 'nueva clase: duración validada');
  await fill('Duración (minutos)', '45'); await fill('Hora', '10:30'); await submit();
  const nl = (await data()).lessons.find((l) => l.studentId === sid && l.minutes === 45 && l.time === '10:30' && l.status === 'programada');
  ok(nl, 'nueva clase: guardada');
  await kk('done-' + nl.id); await wait(300);
  await okw((d) => d.lessons.find((l) => l.id === nl.id).status === 'hecha', 'clase: marcar hecha');

  // Serie semanal: vista previa, alta, edición «esta y las siguientes» y borrado de las siguientes.
  await nav('agenda', 'Agenda');
  await kk('a-series'); await wait(300);
  await fill('Alumno', sid);
  ok((await preview()).startsWith('Se crearán 10 clases'), 'serie: vista previa «' + (await preview()) + '»');
  await submit();
  const series = () => data().then((d) => d.lessons.filter((l) => l.studentId === sid && l.seriesId).sort((a, b) => (a.date < b.date ? -1 : 1)));
  let ser = await series();
  ok(!(await u.dlg()) && ser.length === 10 && new Set(ser.map((l) => l.seriesId)).size === 1, 'serie: 10 clases creadas');
  await kk('a-series'); await wait(300); await fill('Alumno', sid);
  ok((await preview()).startsWith('Ya existen las 10 clases'), 'serie repetida: no duplica');
  await u.key('Escape'); await wait(200);
  await nav('alumnos', 'Alumnos'); await kk('srow-' + sid);
  await kk('edl-' + ser[1].id); await wait(300);
  await fill('Nota de la clase', 'cambio serie'); await submit();
  ok(await u.has('dialog[open] #chP'), 'editar clase de serie: pregunta el alcance');
  await pick('Esta y las siguientes');
  await okw(async () => { ser = await series(); return ser[0].note === '' && ser.slice(1).every((l) => l.note === 'cambio serie') && !(await u.dlg()); }, 'serie: cambio aplicado a esta y las siguientes');
  await kk('edl-' + ser[5].id); await wait(300);
  await pick('Borrar'); await wait(200);
  await pick('Esta y las siguientes');
  await okw(async () => (await series()).length === 5 && !(await u.dlg()), 'serie: borradas esta y las siguientes');

  // v1.7.0 · «Repetir cada semana» en Nueva clase: campos que aparecen, vista previa, límite, alta; y «Toda la serie» al borrar.
  const today = L.todayISO(), D0 = L.addDays(today, 3);
  const DAYS_PL = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];
  const hiddenField = (label) => u.js(`(() => { const f = [...${top}.querySelectorAll('.field')].find((x) => { const l = x.querySelector('label,.flabel'); return l && l.textContent.replace(/ \\*$/, '').trim() === ${JSON.stringify(label)}; }); return !f || f.hidden; })()`);
  await kk('f-lesson'); await wait(300);
  ok(!(await hiddenField('Repetir cada semana')) && await hiddenField('Termina') && (await preview()) === '', 'repetir: casilla visible, «Termina» oculto y sin vista previa al principio');
  await fill('Fecha', D0); await fill('Hora', '09:15'); await fill('Repetir cada semana', true);
  ok(!(await hiddenField('Termina')) && !(await hiddenField('Clases más (máx. 51)')) && await hiddenField('Hasta (incluido)'), 'repetir: al marcar aparecen «Termina» y el número');
  const head = `Todos los ${DAYS_PL[L.isoWeekday(D0) - 1]} a las 09:15. `;
  let pv = await preview();
  ok(pv.startsWith(head + 'Se crearán 10 clases más: el mismo día de la semana a las 09:15, hasta '), 'repetir: vista previa por número «' + pv + '»');
  await fill('Termina', 'until'); await fill('Hasta (incluido)', L.addDays(D0, 14));
  pv = await preview();
  ok(await hiddenField('Clases más (máx. 51)') && pv.startsWith(head + 'Se crearán 2 clases más'), 'repetir: vista previa por fecha «' + pv + '»');
  await fill('Termina', 'count'); await fill('Clases más (máx. 51)', '52'); await submit();
  ok((await msgs()).includes('Entre 1 y 51.') && await u.dlg(), 'repetir: máximo 51 clases más (52 en total)');
  await fill('Clases más (máx. 51)', '3'); await submit();
  const rser = () => data().then((d) => d.lessons.filter((l) => l.studentId === sid && l.time === '09:15').sort((a, b) => (a.date < b.date ? -1 : 1)));
  let rs = await rser();
  ok(!(await u.dlg()) && rs.length === 4 && new Set(rs.map((l) => l.seriesId)).size === 1 && rs[0].seriesId
    && rs.map((l) => l.date).join() === [0, 7, 14, 21].map((n) => L.addDays(D0, n)).join() && rs.every((l) => !('repeat' in l)), 'repetir: clase + 3 semanas en una serie, sin guardar «repeat»');
  // En una clase que ya es de una serie no se ofrece «Repetir».
  await kk('edl-' + rs[1].id); await wait(300);
  ok(await hiddenField('Repetir cada semana') && (await u.js(`${top}.textContent`)).includes('Esta clase es de una serie semanal'), 'repetir: no aparece en una clase de serie (se mantiene el aviso)');
  await u.key('Escape'); await wait(200);
  // Borrar con «Toda la serie»: la primera hecha se conserva; desde la tercera, se ofrecen las tres opciones.
  await kk('done-' + rs[0].id); await okw((d) => d.lessons.find((l) => l.id === rs[0].id).status === 'hecha', 'repetir: primera marcada hecha');
  await kk('edl-' + rs[2].id); await wait(300);
  await pick('Borrar'); await wait(200);
  const chooseBtns = await u.js(`[...${top}.querySelectorAll('button')].map((b) => b.textContent.trim())`);
  ok(['Solo esta', 'Esta y las siguientes', 'Toda la serie'].every((t) => chooseBtns.includes(t)), 'borrar serie: tres opciones (' + chooseBtns.join(' / ') + ')');
  ok((await u.js(`${top}.textContent`)).includes('«Toda la serie» borra 3 clases'), 'borrar serie: recuento de «Toda la serie»');
  await pick('Toda la serie');
  await okw(async () => { rs = await rser(); return rs.length === 1 && rs[0].status === 'hecha' && !(await u.dlg()); }, 'borrar serie: toda la serie borrada salvo la hecha');
  // Editar una clase suelta con «Repetir» la convierte en serie.
  await kk('edl-' + nl.id); await wait(300);
  await fill('Repetir cada semana', true); await fill('Clases más (máx. 51)', '1'); await submit();
  await okw((d) => { const a = d.lessons.find((l) => l.id === nl.id); return a.seriesId && d.lessons.some((l) => l.id !== nl.id && l.seriesId === a.seriesId && l.date === L.addDays(a.date, 7) && l.time === a.time); }, 'repetir: clase suelta editada pasa a serie');

  // Cobro: importe validado, guardado en céntimos y recibo en PDF.
  await nav('cobros', 'Cobros');
  await kk('a-pay'); await wait(300);
  await fill('Alumno', sid); await fill('Importe (€)', 'abc'); await submit();
  ok((await msgs()).some((m) => m.startsWith('Importe no válido')), 'nuevo cobro: importe validado');
  await fill('Importe (€)', '1.234,50'); await fill('Clases que incluye', '5'); await submit();
  const pay = (await data()).payments.find((p) => p.studentId === sid);
  ok(!(await u.dlg()) && pay && pay.amount === 123450 && pay.lessons === 5, 'nuevo cobro: guardado en céntimos');
  const rec = await fileOk('recibo.pdf', () => kk('rc-' + pay.id));
  ok(rec.slice(0, 4).toString() === '%PDF', 'recibo: PDF generado');
  await kk('ep-' + pay.id); await wait(300); await fill('Nota', 'Bono editado'); await submit();
  await okw((d) => d.payments.find((p) => p.id === pay.id).note === 'Bono editado', 'editar cobro: guardado');
  await kk('dp-' + pay.id); await wait(300);
  ok((await u.texts('dialog[open] #askP'))[0].includes('1.234,50'), 'borrar cobro: confirmación con el importe');
  await pick('Borrar');
  await okw((d) => !d.payments.some((p) => p.id === pay.id), 'borrar cobro: borrado');

  // Exportar agenda (.ics).
  await nav('agenda', 'Agenda');
  const icsTxt = await fileOk('agenda.ics', async () => { await kk('a-ics'); await wait(300); await submit(); });
  ok(icsTxt.toString().includes('BEGIN:VCALENDAR') && icsTxt.toString().includes('BEGIN:VEVENT'), '.ics: calendario con clases');
  ok(!(await u.dlg()), '.ics: diálogo cerrado');

  // Tareas: FEN no válida, alta de partida con enlace y asignación.
  await nav('tareas', 'Tareas');
  await kk('a-task'); await wait(300);
  await fill('Título', 'FEN mala'); await fill('FEN', 'esto no es fen'); await submit();
  ok(await u.dlg() && (await msgs()).length > 0 && !(await data()).tasks.some((t) => t.title === 'FEN mala'), 'nueva tarea: FEN no válida rechazada');
  await fill('Tipo', 'partida'); await fill('Título', 'Partida enlace'); await submit();
  ok((await msgs()).includes('Escribe un PGN o un enlace.'), 'nueva tarea: PGN o enlace obligatorio');
  await fill('Enlace', 'https://lichess.org/abcdefgh'); await submit();
  const task = (await data()).tasks.find((t) => t.title === 'Partida enlace');
  ok(!(await u.dlg()) && task && task.kind === 'partida' && task.fen === '', 'nueva tarea: partida guardada');
  await kk('as-' + task.id); await wait(300); await fill('Alumno', sid); await submit();
  await okw((d) => d.tasks.find((t) => t.id === task.id).assigned.some((a) => a.studentId === sid), 'asignar tarea: guardado');
  await kk(`ta-${task.id}-${sid}`); await wait(300);
  await okw((d) => d.tasks.find((t) => t.id === task.id).assigned[0].done === true, 'tarea: marcar hecha');
  await kk(`un-${task.id}-${sid}`); await wait(300); await pick('Quitar');
  await okw((d) => d.tasks.find((t) => t.id === task.id).assigned.length === 0, 'tarea: quitar asignación');
  await kk('dt-' + task.id); await wait(300); await pick('Borrar');
  await okw((d) => !d.tasks.some((t) => t.id === task.id), 'tarea: borrada');

  // Editor de planes: tema nuevo y subirlo; nota de un tema en la ficha.
  await nav('planes', 'Plan de estudio');
  await kk('pd-topic'); await wait(300);
  await fill('Tema', 'Tema de prueba'); await submit();
  let plan = (await data()).plans[0];
  const nt = plan.topics.find((t) => t.title === 'Tema de prueba');
  ok(nt && nt.block === plan.topics[0].block, 'plan: tema añadido');
  const before = plan.topics.indexOf(nt);
  await kk('up-' + nt.id); await wait(400);
  await okw((d) => d.plans[0].topics.findIndex((t) => t.id === nt.id) < before, 'plan: tema subido');
  await kk('pd-assign'); await wait(300); await fill('Alumno', 's1'); await submit();
  await okw((d) => d.students.find((s) => s.id === 's1').plan, 'plan: asignado a otro alumno desde el editor');
  await kk('pd-dup'); await okw((d) => d.plans.length === 2, 'plan: duplicado');
  await nav('alumnos', 'Alumnos'); await kk('srow-s0'); await kk('tab-plan');
  const t0 = (await data()).students.find((s) => s.id === 's0').plan.topics[0];
  await kk('tn-' + t0.id); await wait(300); await fill('Nota', 'Nota del tema'); await submit();
  await okw((d) => d.students.find((s) => s.id === 's0').plan.topics[0].note === 'Nota del tema', 'nota de tema: guardada');
  await kk('tl-' + t0.id); await wait(300); await submit();
  await okw((d) => d.students.find((s) => s.id === 's0').plan.topics[0].taskIds.length === 1, 'tema: tarea vinculada');
  const ppdf = await fileOk('progreso.pdf', async () => { await kk('pl-pdf'); await wait(300); await submit(); });
  ok(ppdf.slice(0, 4).toString() === '%PDF', 'plan: PDF de progreso generado');
  await kk('tab-ficha');

  // Ajustes: validación y guardado.
  await nav('ajustes', 'Ajustes');
  await u.setVal('#setD', '0'); await kk('set-save'); await wait(300);
  ok((await u.texts('#view .form-error'))[0] === 'Los días de recordatorio deben ser un número entre 1 y 365.', 'ajustes: días validados');
  await u.setVal('#setD', '30'); await kk('set-save'); await wait(400);
  await okw((d) => d.settings.reminderDays === 30, 'ajustes: guardados');
  const bk = await fileOk('copia.json', () => kk('bk-exp'));
  ok(JSON.parse(bk.toString()).students.length === 5, 'copia exportada');

  // Informe de gestión en PDF.
  await nav('informes', 'Informes');
  const rep = await fileOk('informe.pdf', () => kk('rep-go'));
  ok(rep.slice(0, 4).toString() === '%PDF', 'informe: PDF generado');

  // Borrar alumno: confirma y borra sus clases y cobros.
  await nav('alumnos', 'Alumnos'); await kk('srow-' + sid);
  await kk('f-del'); await wait(300);
  ok(await u.has('dialog[open] #askT'), 'borrar alumno: pide confirmación');
  await pick('Borrar');
  await okw((d) => d.students.length === 4 && !d.lessons.some((l) => l.studentId === sid) && !d.payments.some((p) => p.studentId === sid), 'borrar alumno: borrado con sus clases y cobros');

  T.snapshot({ 'window.crm': await u.apiKeys('crm'), 'window.CrmLogic': await u.apiKeys('CrmLogic') });
});
